import * as THREE from "three";
import type { Font } from "opentype.js";
import {
  type Paths, area, bounds, circle, connect, deepestPoint, edgeDist, extrude, extrudeArtwork, fromSvgPath, inside, intersect,
  mainContour, mergeSimple, mirrorX, offset, rotate, roundRect, smoothPaths, solid, subtract, tidy, transform,
  translate, union, toPts, islands, sliceMesh,
} from "./geom";
import { buildShell, bottomRadius, type TileSampler } from "./shell";
import { bodyOutline } from "./characters";
import { sculpt, starterOutline, wallProfile } from "./sculpt";
import { FEET, iceShell, sculptIceCream, type ConeFrame } from "./iceCream";
import { overCone } from "./iceCreamModels";
import { burgerStack, burgerWall, sculptBurger, type BurgerFrame } from "./burger";
import { MACARON_RIM, macaronOutline, macaronStack, macaronWall, sculptMacaron, type MacaronFrame } from "./macaron";
import { isBurger, isIceCream, isPlant } from "./starters";
import { shapePaths } from "./shapes";
import { textPaths } from "./fonts";
import { colorOf, isCutout, visibleLayers } from "./colors";
import { MX_STROKE, mxAngle } from "./cherryMx";
import { keychain } from "./keychain";
import { mxSocket, relievePost } from "./mxSocket";
import { edgePicture } from "./types";
import { edgeCap, POST_INSET, PAD_HEIGHT, PAD_RADIUS } from "./edgeCap";
import { recessedLid } from "./recessedLid";
import type { MechModels } from "./models";
import type { Artwork, Design, PieceEdit, TextItem } from "./types";
import { FIRST_LAYER, LayerGrid, match, mergeRecipes, plainOptions, recipe, slabOptions, stackOptions, type Option, type Paint, type Recipe } from "./filaments";

export type Stage = "shell" | "lid" | "cap" | "switch" | "support";
export interface Part { key: string; name: string; geo: THREE.BufferGeometry; color: string; stage: Stage; print: boolean; upright?: boolean;
  /** how it looks when that differs from its filament, because another one shines through */
  look?: string;
  /** picture pieces joined into this part (same colour, touching), so a click can still pick the one under the pointer */
  members?: { idx: number; piece?: number; paths: Paths }[] }
export interface Region {
  idx: number; color: string; paths: Paths; z: number; h: number;
  /** index into art.pieces when this is a single edited piece */ piece?: number;
  /** the picture's main colour, printed as the button top itself rather than as a raised layer */ base?: boolean;
}
export interface Model {
  parts: Part[];
  outline: Paths;      // footprint of the shell
  lidOutline: Paths;   // footprint of the button top
  cavity: Paths;
  /** colour of the button top: the picture's main colour when it forms the top */
  lidColor: string;
  regions: Region[];   // artwork colours on the lid (2D preview uses these)
  texts: { id: string; paths: Paths; halo: Paths; color: string; haloColor: string; surface: TextItem["surface"] }[];
  mech: [number, number];
  /** switch rotation in degrees (turned to fit narrow or diagonal shapes) */
  mechAngle: number;
  socketFoot: Paths;
  charm: Paths;
  dims: { dome: boolean; plateZ: number; floorZ: number; guideH: number; travel: number; shellH: number; lidZ: number; lidT: number; top: number; w: number; d: number };
  warnings: string[];
  /** friendly notes about automatic fixes */
  notes: string[];
  /** how much the shape was auto-grown (1 = not at all) */
  grown: number;
  feet: Paths;
  magnet: Paths;
  /** picture → mm mapping (see artToMm), null without a flat picture */
  artMap: number[] | null;
  /** how each colour is printed when only the user's filaments are used */
  recipes: Recipe[];
}

// Mechanism heights (mm, from the supplied models and an MX-style switch)
// Two sets from the supplied files:
//  · dome: clicker-base socket (24 mm, plate top at 12 mm) + clicker-top dome cap
//  · stem: clicker-base2 slim socket (15.7 mm box, kept at its own file height) + top2 plug or top3 pocket
// clicker-base2 is the switch-shaped hole itself (centre post, body, clip notches, flange), at its own file height.
const BASE2_Z = 0.81;      // its lowest point in the file: the bottom of the centre-post hole
const BASE2_PLATE = 8.6;   // where it widens to 15.7 mm: the switch's plate line
const BASE2_WALL = 2.2;    // socket wall around the hole
const HOUSING_TOP = 18.6;  // switch housing top in the clicker-base socket
const HOUSING_TOP_B2 = BASE2_PLATE + 6.6; // MX housing stands 6.6 mm above its plate line

/* ------------------------------------------------------------------ */
/* Artwork -> millimetre polygons                                      */
/* ------------------------------------------------------------------ */
const pxCache = new Map<string, Paths>();
function layerPx(d: string): Paths {
  let p = pxCache.get(d);
  if (!p) {
    p = fromSvgPath(d, (x, y) => [x, -y], 8);
    if (pxCache.size > 400) pxCache.clear();
    pxCache.set(d, p);
  }
  return p;
}

export interface ArtGeo { regions: { idx: number; paths: Paths }[]; silhouette: Paths; map: number[] }

/**
 * The picture ↔ millimetre mapping, as plain numbers so it can leave the worker:
 * [centre x, centre y, scale, cos, sin, shift x, shift y, grow, grow centre x, grow centre y].
 */
export function artToMm(m: number[], x: number, y: number): [number, number] {
  const X = (x - m[0]) * m[2], Y = (-y - m[1]) * m[2];
  const px = X * m[3] - Y * m[4] + m[5], py = X * m[4] + Y * m[3] + m[6];
  const g = m[7] ?? 1, gx = m[8] ?? 0, gy = m[9] ?? 0;
  return [(px - gx) * g + gx, (py - gy) * g + gy];
}
export function mmToArt(m: number[], X: number, Y: number): [number, number] {
  const g = m[7] ?? 1, gx = m[8] ?? 0, gy = m[9] ?? 0;
  const px = (X - gx) / g + gx - m[5], py = (Y - gy) / g + gy - m[6];
  const a = px * m[3] + py * m[4], b = -px * m[4] + py * m[3];
  return [a / m[2] + m[0], -(b / m[2] + m[1])];
}

// A guided lid sits inside the wall. Leave the requested border on the lid
// itself, so the edges of the picture aren't clipped away by the wall.
// The border is the space between the picture and the edge of the button top.
function tracedBorder(_art: Artwork | null, d: Design) {
  const inset = d.fit.guide ? d.shell.wall + d.fit.skirtGap : 0;
  return d.shape.border + inset;
}

/** Place the traced layers in mm and split them into non-overlapping colour regions. */
export function artInMm(art: Artwork | null, d: Design): ArtGeo | null {
  if (!art || !art.layers.length) return null;
  const px = visibleLayers(art).map((l) => ({ idx: l.idx, p: layerPx(l.d) }));
  if (!px.length) return null;
  const cutout = isCutout(art);
  const sil0 = cutout ? union(px.flatMap((l) => l.p)) : px[0].p;
  const b = bounds(sil0);
  if (!b) return null;
  const s = d.shape;
  const traced = s.id === "traced";
  const box = traced ? Math.max(4, s.size - 2 * tracedBorder(art, d)) : s.size * 0.68 * s.artScale;
  const k = box / Math.max(b.w, b.h);
  const r = (s.artRot * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r);
  const ox = traced ? 0 : s.artX, oy = traced ? 0 : s.artY;
  const f = (x: number, y: number): [number, number] => {
    const X = (x - b.cx) * k, Y = (y - b.cy) * k;
    return [X * cs - Y * sn + ox, X * sn + Y * cs + oy];
  };
  const mm = px.map((l) => ({ idx: l.idx, p: transform(l.p, f) }));
  const raw = mm.map((l, i) => ({ idx: l.idx, paths: !cutout && i < mm.length - 1 ? subtract(l.p, mm[i + 1].p) : l.p }));
  let regions = raw
    .map((r0) => {
      const cleaned = tidy(r0.paths, 0.12);
      // Rounding a concave corner must not expand it into a neighbouring fill.
      return { ...r0, paths: cutout ? intersect(cleaned, r0.paths) : cleaned };
    })
    .filter((r0) => area(r0.paths) > 0.05);
  let silhouette = cutout ? transform(sil0, f) : mm[0].p;
  // Remove background: only the background colour's pieces that reach the picture's edge go. The same
  // colour enclosed by the picture (the white of an eye, a highlight) stays.
  const bg = art.dropBg && art.borderLabel >= 0 ? art.mapping[art.borderLabel] : -1;
  const bgRaw = bg >= 0 ? raw.find((r0) => r0.idx === bg) : undefined;
  if (bgRaw) {
    const e = Math.max(b.w, b.h) * 0.012;
    const frame = transform(subtract(roundRect(b.cx, b.cy, b.w + 2 * e, b.h + 2 * e, 0), roundRect(b.cx, b.cy, b.w - 2 * e, b.h - 2 * e, 0)), f);
    const edge = islands(bgRaw.paths).filter((isl) => area(intersect(isl, frame)) > 0.01);
    if (edge.length) {
      const cut = offset(union(edge.flat()), 0.05);
      const sil = subtract(silhouette, cut);
      if (area(sil) > 1) {
        silhouette = sil;
        regions = regions.map((r0) => (r0.idx === bg ? { ...r0, paths: subtract(r0.paths, cut) } : r0)).filter((r0) => area(r0.paths) > 0.05);
      }
    }
  }
  return { regions, silhouette, map: [b.cx, b.cy, k, cs, sn, ox, oy, 1, 0, 0] };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
/** The stem plug (clicker-top2) turned upside down, lowest point back at z = 0. */
const flipped = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
function stemUp(g: THREE.BufferGeometry) {
  let f = flipped.get(g);
  if (!f) {
    f = g.clone().rotateX(Math.PI);
    f.computeBoundingBox();
    f.translate(0, 0, -f.boundingBox!.min.z);
    // The supplied top2 STL has an open outer rim at its join to the
    // lid. Close that ring just inside the lid, above the cross recess.
    const top = f.boundingBox!.max.z - f.boundingBox!.min.z;
    const pos = f.getAttribute("position"), cap: number[] = [];
    for (let i = 0; i < pos.count; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = i + j, b = i + (j + 1) % 3;
        const rim = (v: number) => pos.getZ(v) > top - .001 && Math.hypot(pos.getX(v), pos.getY(v)) > 2.9;
        if (rim(a) && rim(b)) cap.push(pos.getX(b), pos.getY(b), top, pos.getX(a), pos.getY(a), top, 0, 0, top + .05);
      }
    }
    if (cap.length) f.setAttribute("position", new THREE.Float32BufferAttribute([...pos.array, ...cap], 3));
    f.computeVertexNormals();
    flipped.set(g, f);
  }
  return f;
}

function place(g: THREE.BufferGeometry, x: number, y: number, z: number, sxy = 1, deg = 0) {
  const c = g.clone();
  if (sxy !== 1) c.scale(sxy, sxy, 1);
  if (deg) c.rotateZ((deg * Math.PI) / 180);
  c.translate(x, y, z);
  return c;
}

/** A w×w rounded square centred on m, turned by deg degrees. */
function squareAt(m: [number, number], w: number, r: number, deg = 0): Paths {
  return deg ? translate(rotate(roundRect(0, 0, w, w, r), deg), m[0], m[1]) : roundRect(m[0], m[1], w, w, r);
}

/** Switch angles to try, straight first. The socket is square, so ±45° covers every turn. */
const SWITCH_ANGLES = [0, 7.5, -7.5, 15, -15, 22.5, -22.5, 30, -30, 37.5, -37.5, 45];

/** Touching picture pieces of one colour print as a single piece, at the height of the biggest one, so a
 * piece recoloured to match its surroundings blends in instead of standing up with its own edge. Only raised
 * pieces join each other: none sinks into the button top, even in the top's colour. A piece given its own lift stays apart. */
export function joinSameColour(regions: Region[], artClip: Paths, art: Artwork | null) {
  const own = (r: Region) => r.piece !== undefined && !!art?.pieces?.[r.piece]?.lift;
  const touch = (a: Paths, b: Paths) => area(intersect(offset(a, 0.2), b)) > 0.002;
  const parent = regions.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  regions.forEach((r, i) => {
    if (own(r)) return;
    for (let j = i + 1; j < regions.length; j++) {
      const o = regions[j];
      if (!own(o) && o.color.toLowerCase() === r.color.toLowerCase() && touch(r.paths, o.paths)) parent[find(i)] = find(j);
    }
  });
  const groups = new Map<number, Region[]>();
  regions.forEach((r, i) => { const g = find(i); groups.set(g, [...(groups.get(g) ?? []), r]); });
  return [...groups.values()].map((members) => {
    if (members.length === 1) return { host: members[0], paths: members[0].paths, members };
    const host = members.reduce((a, b) => (area(b.paths) > area(a.paths) ? b : a));
    // close the hairline cracks left between the pieces, without spilling onto the colours around them
    const others = regions.filter((r) => !members.includes(r)).flatMap((r) => r.paths);
    const closed = offset(offset(union(members.flatMap((m) => m.paths)), 0.15), -0.15);
    return { host, paths: subtract(intersect(closed, artClip), others), members };
  });
}

/* ------------------------------------------------------------------ */
/* Main build                                                          */
/* ------------------------------------------------------------------ */
export interface BuildInput {
  design: Design;
  art: Artwork | null;
  artGeo: ArtGeo | null;
  fonts: Map<string, Font>;
  models: MechModels | null;
  lockedOutline: Paths | null;
  tile: TileSampler | null;
  /** print with these filaments only */
  paint?: Paint | null;
}

/** A closed hollow inside a solid: the same surface, facing the other way. */
function hollow(g: THREE.BufferGeometry) {
  const c = g.index ? g.toNonIndexed() : g.clone();
  for (const a of [c.attributes.position, c.attributes.normal]) if (a) for (let i = 0; i < a.count; i += 3) {
    const [x, y, z] = [a.getX(i), a.getY(i), a.getZ(i)];
    a.setXYZ(i, a.getX(i + 1), a.getY(i + 1), a.getZ(i + 1));
    a.setXYZ(i + 1, x, y, z);
  }
  const n = c.attributes.normal;
  if (n) for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return c;
}

const scaleAbout = (a: Paths, k: number, cx: number, cy: number) => transform(a, (x, y) => [cx + (x - cx) * k, cy + (y - cy) * k]);

export function buildModel(inp: BuildInput): Model {
  const { design: d, art, fonts, models, lockedOutline, tile } = inp;
  let artGeo = inp.artGeo;
  const warnings: string[] = [];
  const notes: string[] = [];
  const parts: Part[] = [];
  const paint = inp.paint?.spools.length ? inp.paint : null;
  // sculpted tops have no flat face to lay colours on: those use whole filaments
  const layering = !!paint?.shades && !d.starter;
  const recipes: Recipe[] = [];

  /* ---------- removed pieces take their area out of the clicker's shape too ---------- */
  if (artGeo && art?.pieces?.some((e) => e.hide)) {
    let gone: Paths = [];
    for (const e of art.pieces.filter((x) => x.hide)) {
      const r: ArtGeo["regions"][number] | undefined = artGeo.regions.find((x) => x.idx === e.idx);
      if (!r) continue;
      const [mx, my] = artToMm(artGeo.map, e.x, e.y);
      const isl = islands(r.paths).find((q) => inside(q, mx, my));
      if (!isl) continue;
      // a piece inside the picture (a highlight, a spot) is filled with the colour around it, not left as a hole
      const ring = subtract(offset(isl, 0.4), isl);
      if (area(subtract(ring, artGeo.silhouette)) < 0.02) {
        let host = -1, most = 0;
        artGeo.regions.forEach((o, i) => { if (o !== r) { const a = area(intersect(o.paths, ring)); if (a > most) { most = a; host = i; } } });
        if (host >= 0) {
          const fill = offset(isl, 0.05);
          artGeo = { ...artGeo, regions: artGeo.regions.map((o, i): ArtGeo["regions"][number] => (i === host ? { ...o, paths: union(o.paths, fill) } : o === r ? { ...o, paths: subtract(o.paths, fill) } : o)) };
          continue;
        }
      }
      gone = union(gone, isl);
    }
    if (gone.length) {
      const cut = offset(gone, 0.05);
      const sil = subtract(artGeo.silhouette, cut);
      if (area(sil) > 1) artGeo = { ...artGeo, silhouette: sil, regions: artGeo.regions.map((r) => ({ ...r, paths: subtract(r.paths, cut) })) };
    }
  }

  /* ---------- silhouette ---------- */
  let outline: Paths;
  // the button top of a hug shape: the picture's own outline plus the border, notches and all
  let lidShape: Paths | null = null;
  if (d.starter) {
    const profile = starterOutline(d.starter, d.shape.size, d.shell.wall + d.fit.skirtGap, d.sculpt);
    outline = profile.shell;
    lidShape = profile.lid;
  } else if (d.shape.lock && lockedOutline) outline = lockedOutline;
  else if (d.shape.id === "traced") {
    if (artGeo) {
      const border = d.shape.border, inset = tracedBorder(art, d) - border;
      let t = offset(artGeo.silhouette, border);
      t = connect(t, Math.max(1.6, border * 1.6));
      t = smoothPaths(solid(tidy(t, 0.3)), 0.4, Math.round(d.shape.smooth));
      lidShape = solid(t);
      if (inset > 0) {
        // the shell wraps round the top; only the shell is smoothed and rounded
        let o = offset(lidShape, inset);
        o = connect(o, Math.max(3, (border + inset) * 1.6));
        o = smoothPaths(solid(o), 0.5, Math.round(d.shape.smooth * 3));
        o = tidy(o, 1.2);
        outline = solid(union(o, offset(lidShape, inset)));
      } else outline = lidShape;
    } else outline = circle(0, 0, d.shape.size / 2, 128);
  } else {
    outline = solid(shapePaths(d.shape.id, d.shape.size, d.shape));
  }
  if (!outline.length) outline = circle(0, 0, d.shape.size / 2);
  let ob = bounds(outline)!;

  const wall = d.shell.wall;
  let cavity = solid(offset(outline, -wall));

  /* ---------- mechanism placement (auto-grows the shape until the switch fits) ---------- */
  const sock = d.fit.sockScale;
  const dome = d.mech.kind === "dome";
  const picture = !!art && edgePicture(d) && !dome;
  const sockW = dome ? 24 : 15.7 + 2 * BASE2_WALL;
  const foot = (m: [number, number], deg = 0) => squareAt(m, sockW * sock, dome ? 2.4 : 0.8, deg);
  const half = (sockW * sock) / 2;
  // with the inner wall on, the socket must also stay inside the wall, so the wall can run full height all round
  // A filled shell needs a continuous ledge around the socket pocket,
  // even at a re-entrant corner of the resampled picture outline.
  const room = d.fit.guide ? d.fit.skirtGap + d.fit.guideWall + 0.8
    : d.starter ? d.fit.skirtGap : picture && d.shell.fill ? .3 : 0;
  // the room the socket may use: the cavity, shrunk by the inner wall when it is on
  const zoneOf = (cav: Paths) => (cav.length ? offset(cav, 0.05 - room) : []);
  const fitsZone = (zone: Paths, m: [number, number], deg = 0) => zone.length > 0 && area(subtract(foot(m, deg), zone)) <= 0.4;
  const fits = (cav: Paths, m: [number, number], deg = 0) => fitsZone(zoneOf(cav), m, deg);
  /** The angle at which the socket fits at m (straight preferred), or null if it fits at none. */
  const angleAt = (zone: Paths, m: [number, number]): number | null => {
    if (!zone.length || !inside(zone, m[0], m[1])) return null;
    const e = edgeDist(zone, m[0], m[1]);
    if (e < half - 0.6) return null;           // too tight whichever way it turns
    if (e >= half * Math.SQRT2 + 0.1) return 0; // room for it at any angle
    for (const a of SWITCH_ANGLES) if (fitsZone(zone, m, a)) return a;
    return null;
  };
  type Spot = { m: [number, number]; a: number };
  /** The spot nearest to `c` where the socket fits, turned if it must (rings around c, closest first), or null. */
  const nearestFit = (cav: Paths, c: [number, number]): Spot | null => {
    const zone = zoneOf(cav);
    const a0 = angleAt(zone, c);
    if (a0 !== null) return { m: c, a: a0 };
    if (!cav.length) return null;
    const deep = deepestPoint(cav), aDeep = angleAt(zone, deep);
    if (aDeep === null) return null; // no room anywhere: don't search
    const b = bounds(cav)!, R = Math.max(b.w, b.h);
    for (let r = 0.75; r <= R; r += 0.75) {
      const n = Math.max(8, Math.min(48, Math.round((2 * Math.PI * r) / 1.5)));
      for (let i = 0; i < n; i++) {
        const t = (i / n) * Math.PI * 2;
        const m: [number, number] = [c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r];
        const a = angleAt(zone, m);
        if (a !== null) return { m, a };
      }
    }
    return { m: deep, a: aDeep };
  };
  /** Middle of a shape: the centre of its area (steady with ears, whiskers, tails). */
  const middle = (o: Paths): [number, number] => {
    const m = mainContour(o);
    if (!m) return [ob.cx, ob.cy];
    const p = toPts(m);
    let A = 0, X = 0, Y = 0;
    for (let i = 0; i < p.length; i++) {
      const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length], k = x0 * y1 - x1 * y0;
      A += k; X += (x0 + x1) * k; Y += (y0 + y1) * k;
    }
    return Math.abs(A) < 1e-6 ? [ob.cx, ob.cy] : [X / (3 * A), Y / (3 * A)];
  };

  // the switch goes in the middle of the shape; if it doesn't fit right there, the nearest spot
  // to the middle that fits. The shape itself is never changed for it, only grown as a last resort.
  const mid0 = middle(outline);
  const target: [number, number] = d.mech.auto ? mid0 : [mid0[0] + d.mech.x, mid0[1] + d.mech.y];
  const first = d.mech.auto ? nearestFit(cavity, target) : null;
  let mech: [number, number] = first ? first.m : target;
  let mechA = first ? first.a : d.mech.auto ? 0 : angleAt(zoneOf(cavity), target) ?? 0;
  let grown = 1;
  if (!fits(cavity, mech, mechA) && d.fit.autoGrow) {
    // 1) a hand-placed switch that doesn't fit moves to the nearest spot that does
    if (!d.mech.auto) {
      const s = nearestFit(cavity, target);
      if (s) { mech = s.m; mechA = s.a; notes.push("The switch was moved to the nearest spot where it fits."); }
    }
    // 2) no room anywhere: grow the whole shape around its middle, then place nearest the middle again
    if (!fits(cavity, mech, mechA)) {
      const [cx, cy] = mid0;
      const at = (k: number) => {
        // Keep the sliding clearance in millimetres when growing a small sculpt.
        if (d.starter) {
          const { lid, shell: o } = starterOutline(d.starter, d.shape.size * k, wall + d.fit.skirtGap, d.sculpt);
          const cav = solid(offset(o, -wall));
          return { o, cav, lid, s: nearestFit(cav, [target[0] * k, target[1] * k]) };
        }
        const o = scaleAbout(outline, k, cx, cy), cav = solid(offset(o, -wall));
        return { o, cav, s: nearestFit(cav, [cx + (target[0] - cx) * k, cy + (target[1] - cy) * k]) };
      };
      let lo = 1, hi = 1, hit = null as ReturnType<typeof at> | null;
      for (let i = 0; i < 16 && !hit; i++) { lo = hi; hi *= 1.08; const r = at(hi); if (r.s) hit = r; }
      // Thin symbols can otherwise turn into very long clickers or fail to
      // fit at all. Support the socket locally when scaling would exceed 60%.
      if (art?.twemoji && d.shape.id === "traced" && !d.shape.lock && (!hit || hi > 1.6)) {
        mech = [cx, cy]; mechA = 0;
        const support = offset(foot(mech), wall + room + 0.5);
        outline = solid(connect(union(outline, support), 2 * (wall + room + 1)));
        cavity = solid(offset(outline, -wall));
        // the top grows the same centre: the whole outline when it is the top, else what fits inside the wall
        if (lidShape) lidShape = tracedBorder(art, d) === d.shape.border ? outline : solid(union(lidShape, offset(support, -(wall + d.fit.skirtGap))));
        ob = bounds(outline)!;
        notes.push("Added a wider centre so the switch fits under this emoji.");
      } else if (hit) {
        for (let i = 0; i < 4; i++) { const mid = (lo + hi) / 2, r = at(mid); if (r.s) { hi = mid; hit = r; } else lo = mid; }
        grown = hi;
        outline = hit.o; cavity = hit.cav; mech = hit.s!.m; mechA = hit.s!.a; ob = bounds(outline)!;
        if (lidShape) lidShape = hit.lid ?? scaleAbout(lidShape, grown, cx, cy);
        if (artGeo) artGeo = {
          silhouette: scaleAbout(artGeo.silhouette, grown, cx, cy),
          regions: artGeo.regions.map((r) => ({ ...r, paths: scaleAbout(r.paths, grown, cx, cy) })),
          map: [...artGeo.map.slice(0, 7), grown, cx, cy],
        };
        notes.push(`Grown to ${Math.max(ob.w, ob.h).toFixed(0)} mm so the switch fits inside.`);
      }
    }
  }
  const socketFoot = foot(mech, mechA);
  if (!fits(cavity, mech, mechA))
    warnings.push("The switch socket doesn't fit inside this shape. Turn on “Auto-grow” in Fit, make it bigger, or use a thinner wall.");

  // Size the socket from the sliding bore, before adding stationary features.
  if (d.starter) {
    outline = bodyOutline(d, outline);
    ob = bounds(outline)!;
  }
  const sculptedPocket = !!d.starter && !dome;
  const recessed = sculptedPocket || picture;
  const capH = dome ? 10 : recessed ? 0 : 4.2;
  // A cone narrows below the switch, so its foot is solid and the switch
  // stands on top of it. That takes the socket with its own floor.
  const cone = d.starter === "icecream";
  const floor = d.under.floor + (cone ? FEET[d.sculpt.cone] * Math.max(1, ob.w / 38) : 0);
  const optimized = d.fit.mxClearance || cone;
  const originalPlate = dome ? 12 : BASE2_PLATE;
  // Keep at least .16 mm between the end of the bore and the shell floor.
  const plateZ = optimized ? Math.max(originalPlate, floor + 8.2) : originalPlate;
  const housingTop = (dome ? HOUSING_TOP : HOUSING_TOP_B2) + (plateZ - originalPlate);
  const capZ = housingTop + d.fit.seat;
  // Add height above either recessed stem so the cross stays seated.
  const riser = recessed ? 0 : d.shell.extra;
  // The reference picture cap extends below the end of its stem.
  const lidZ = capZ + capH + riser - (picture ? POST_INSET : 0);
  const pictureT = Math.max(6.8, d.relief.edgeLid) + d.shell.extra;
  // printed as it stands, a layered top has to end on a whole layer
  const lidT = picture ? (layering ? new LayerGrid(paint!.layer, 0, 1).whole(pictureT) : pictureT)
    : sculptedPocket ? Math.max(5.6, d.relief.lid) + d.shell.extra : d.relief.lid;
  if (sculptedPocket && capZ - d.fit.travel + 4.35 < housingTop + .04)
    warnings.push("The recessed top may hit the switch housing on a full press. Raise the keycap seat or reduce press travel.");
  // Sculpted buttons slide inside the rim, even without the optional guide.
  const rim = cone ? 1.2 : d.starter === "latte" ? 2.6 : d.starter === "macaron" ? MACARON_RIM - lidT : d.starter === "egg" ? -.25 : .5;
  // On an edge picture the cap itself guides the press. Its shoulder
  // ends level with the rim at full stroke, with the artwork still raised.
  const shellH = picture ? lidZ + lidT - MX_STROKE
    : d.starter ? lidZ + lidT + rim : lidZ - d.fit.travel;
  const texDepth = d.shell.texture === "smooth" ? 0 : d.shell.depth;

  /* ---------- lid footprint ---------- */
  let lidOutline = lidShape ?? outline;
  if (picture) {
    // Size the shell around the finished cap, after switch placement and
    // auto-grow. Keep the artwork, pocket and switch axis in cap coordinates.
    cavity = solid(offset(lidOutline, d.fit.skirtGap));
    outline = solid(offset(lidOutline, wall + d.fit.skirtGap));
    ob = bounds(outline)!;
  }
  // with the inner wall, the whole top sinks into the base: nothing sticks out. A hug shape's top keeps
  // the picture's exact outline (the wall wraps round it); others are exactly the wall's size.
  else if (d.fit.guide && !d.starter) {
    const room = solid(offset(cavity, -d.fit.skirtGap));
    lidOutline = lidShape ? solid(intersect(lidShape, room)) : room;
  }

  /* ---------- text polygons ---------- */
  const textGeo: Model["texts"] = [];
  for (const t of d.texts) {
    const font = fonts.get(t.font);
    if (!font || !t.text.trim()) continue;
    let p = textPaths(font, t.font, t.text, t.size, t.spacing, t.curve);
    p = rotate(p, t.rot);
    p = translate(p, t.x, t.y);
    const halo = t.halo > 0 ? subtract(offset(p, t.halo), p) : [];
    textGeo.push({ id: t.id, paths: p, halo, color: t.color, haloColor: t.haloColor, surface: t.surface });
  }
  const lidTexts = textGeo.filter((t) => t.surface === "lid");
  const textFoot = union(lidTexts.flatMap((t) => (t.halo.length ? union(t.paths, t.halo) : t.paths)));

  /* ---------- artwork regions on the lid ---------- */
  const regions: Region[] = [];
  // top edge rounding of the button top; a thin border around a traced picture rounds less, so the picture isn't trimmed
  const lidMargin = d.shape.id === "traced" && !d.shape.lock && artGeo
    ? d.shape.border : Infinity;
  const round = d.starter ? 0 : Math.min(d.relief.bevel, lidT * 0.6, Math.max(0, lidMargin - 0.05));
  const artClip = offset(lidOutline, -Math.max(0, d.relief.inset, round > 0.05 ? round + 0.05 : 0));
  const artTop = lidZ + lidT;
  // With a hug shape the picture's main colour can be the top itself, so the emoji *is* the button
  // instead of a picture stuck on a plain plate. Only a colour that covers a good part of the picture counts.
  let baseIdx = -1;
  if (artGeo && art && d.relief.base && d.shape.id === "traced") {
    const whole = area(artGeo.silhouette);
    let best = 0;
    for (const r of artGeo.regions) { const a = area(r.paths); if (a > best) { best = a; baseIdx = r.idx; } }
    if (best < whole * 0.3) baseIdx = -1;
  }
  if (artGeo && art) {
    const edits = art.pieces ?? [];
    artGeo.regions.forEach((r, i) => {
      let p = intersect(r.paths, artClip);
      if (textFoot.length) p = subtract(p, textFoot);
      if (area(p) < 0.05) return;
      const st = d.relief.style;
      let h = st === "flat" ? d.relief.height : st === "pop" ? d.relief.height * 2 : st === "inlay" ? 0 : d.relief.height + i * d.relief.step;
      h += art.lift[r.idx] ?? 0;
      const color = colorOf(art, r.idx);
      const mine = edits.map((e, n) => ({ e, n })).filter((x) => x.e.idx === r.idx);
      const base = r.idx === baseIdx || undefined;
      if (!mine.length) { regions.push({ idx: r.idx, color, paths: p, z: artTop, h, base }); return; }
      // single pieces that were edited are cut out and built on their own
      const rest: Paths = [];
      for (const isl of islands(p)) {
        let hit: { e: PieceEdit; n: number } | null = null;
        for (const x of mine) { const [mx, my] = artToMm(artGeo!.map, x.e.x, x.e.y); if (inside(isl, mx, my)) hit = x; }
        if (!hit) { rest.push(...isl); continue; }
        if (hit.e.hide) continue;
        regions.push({ idx: r.idx, piece: hit.n, color: hit.e.color ?? color, paths: isl, z: artTop, h: h + (hit.e.lift ?? 0) });
      }
      if (rest.length) regions.push({ idx: r.idx, color, paths: rest, z: artTop, h, base });
    });
  }

  // The main colour is the top, so it normally needn't stand up. But where the picture leaves part of the
  // top bare (a border, a removed middle), it still rises like the other colours, so its shape reads.
  let raiseBase = false;
  if (baseIdx >= 0 && d.relief.style !== "inlay") {
    const clip = area(artClip);
    const bare = clip > 0 ? area(subtract(artClip, union(regions.flatMap((r) => r.paths)))) / clip : 0;
    raiseBase = bare > 0.03;
  }

  /* ---------- lid ---------- */
  // limited to the user's filaments, a colour given to the top itself has to be mixed like any other
  const lidWant = paint && d.partColors?.lid ? d.partColors.lid : baseIdx >= 0 && art ? colorOf(art, baseIdx) : d.starter === "egg" || d.starter === "mushroom" ? d.colors.shell : d.colors.lid;
  const inlayD = Math.min(0.8, lidT - 0.8);
  const lidFoot = squareAt(mech, recessed ? 16.48 : dome ? 18 : 6, recessed ? 1.4 : 2, mechA);
  const fitsLid = area(subtract(lidFoot, lidOutline)) <= (recessed ? .001 : .4);
  if (sculptedPocket && !fitsLid) throw new Error("The stem pocket extends outside the top. Centre the switch or enable Auto-grow in Fit.");
  if (sculptedPocket && !models) throw new Error("Could not load the recessed stem. Reload the page to retry.");

  /* ---------- filaments of the button top: its own, and what is buried under its face ---------- */
  const flush = d.relief.style === "inlay";
  if (flush && regions.length) {
    // Slicers give the overlap to the colours listed first in printGroups.
    regions.forEach((r) => { r.z = lidZ + lidT - inlayD; r.h = inlayD + 0.02 + (art?.lift[r.idx] ?? 0) + (r.piece !== undefined ? art?.pieces?.[r.piece]?.lift ?? 0 : 0); });
  }
  // an unraised main colour is already there: it is the top
  const raised = joinSameColour(regions.filter((x) => !x.base || raiseBase), artClip, art);
  const textH = (t: { id: string }) => d.texts.find((x) => x.id === t.id)!.height;
  const haloH = (h: number) => Math.max(0.4, h * 0.55);
  const tallest = Math.max(0, ...raised.map(({ host }) => host.z + host.h - artTop), ...lidTexts.map((t) => Math.max(textH(t), t.halo.length ? haloH(textH(t)) : 0)));
  const flat = new LayerGrid(paint?.layer ?? FIRST_LAYER, 0, 1);
  // Picture caps print as they stand; the other tops print face down, resting on their highest colour.
  const grid = layering ? (picture ? new LayerGrid(paint!.layer, lidZ, 1) : new LayerGrid(paint!.layer, artTop + (tallest > 0.03 ? flat.whole(tallest) : 0), -1)) : null;
  /** where a raised colour ends: on a layer line, at least one layer up */
  const level = (z: number) => {
    if (!grid || z < artTop + 0.03) return z;
    // face down, the highest colour is what rests on the bed
    if (grid.dir < 0 && z > artTop + tallest - 1e-6) return grid.origin;
    const top = grid.snap(z);
    return top > artTop + 0.01 ? top : artTop + paint!.layer;
  };
  let lidPick: Option | null = null, slab: Paths = [];
  if (paint && !d.starter) {
    let options = plainOptions(paint);
    if (grid) {
      // The slab stays clear of the rounded edge and leaves one line of the top's own filament around it.
      const rim = Math.max(0.45, round > 0.05 ? round - Math.sqrt(Math.max(0, 0.08 * round - 0.0016)) : 0);
      const covered = union([...raised.flatMap((r) => r.paths), ...textFoot]);
      slab = offset(offset(subtract(offset(lidOutline, -rim), covered), -0.25), 0.25);
      slab = intersect(slab, offset(lidOutline, -rim));
      // solid plastic above the switch pocket, less a skin to close it
      const room = lidT - (picture ? 4.776 : 0) - 0.5;
      if (area(slab) > 6) options = slabOptions(paint, room, grid.depths(artTop, room));
    }
    lidPick = match([{ want: lidWant, options }])[0];
    recipes.push(recipe(lidWant, lidPick, "Button top"));
  }
  const lidColor = lidPick?.topHex ?? lidWant;
  const post = (g: THREE.BufferGeometry) => optimized ? relievePost(g, d.fit.capScale) : g;
  // For an undersized picture, show the blank cap with a placement
  // warning. The export check blocks it until the pocket can be cut.
  const plate = picture && fitsLid
    ? edgeCap(lidOutline, lidZ, lidT, round, mech, mechA, d.fit.capScale, optimized)
    : sculptedPocket && models
      ? recessedLid(lidOutline, lidZ, lidT, post(models.recess), mech, mechA, d.fit.capScale)
      : extrude(lidOutline, lidT, lidZ, round);
  if (plate) parts.push({ key: "lid", name: "Button top", geo: plate, color: lidColor, stage: "lid", print: true, upright: picture });
  if (plate && lidPick?.under) {
    const core = extrude(slab, lidPick.u, artTop - lidPick.t - lidPick.u);
    const face = extrude(slab, 0.03, artTop);
    if (core && face) {
      parts[parts.length - 1].geo = mergeSimple([plate, hollow(core)]);
      parts.push({ key: "lid-under", name: "Button top (under layer)", geo: core, color: lidPick.underHex, stage: "lid", print: true });
      // shows the mixed colour on screen; the slab itself is hidden inside
      parts.push({ key: "lid-look", name: "Button top", geo: face, color: lidPick.look, stage: "lid", print: false });
    }
  }
  if (picture && fitsLid && d.relief.stemPad) {
    const pad = extrude(circle(...mech, PAD_RADIUS, 96), PAD_HEIGHT, lidZ)!;
    parts.push({ key: "stem-pad", name: "Remove before assembly", geo: pad, color: lidColor, stage: "support", print: true });
  }
  // A sculpted lid already runs inside the bore. Its guide needs only
  // the requested extension, with room above the floor at full travel.
  const stroke = Math.max(4.6, d.fit.travel);
  // Fill only up to the socket rim. Keep the complete press path above
  // that deck, even for a low seat or a long travel setting.
  const sockTop = plateZ + (dome ? 6 : 1.4);
  const deck = (d.shell.fill || cone) && models && fits(cavity, mech, mechA)
    ? Math.min(sockTop - .02, lidZ - stroke - .45) : floor;
  const floorZ = Math.max(floor, deck);
  const boreRadius = (bounds(cavity)?.w ?? 0) / 2;
  const socketReach = Math.max(...toPts(socketFoot[0]).map(([x, y]) => Math.hypot(x, y)));
  const frame: ConeFrame & { bore: number } = { R: ob.w / 2, H: shellH, deck: floorZ, waist: Math.max(socketReach + 1.1, .39 * ob.w), base: floor - 1, bore: boreRadius,
    ...(cone && overCone(d.sculpt) && { hem: lidZ, hood: lidZ - d.fit.travel - .6 }) };
  const layers: BurgerFrame & MacaronFrame = { R: ob.w / 2, H: shellH, bore: boreRadius, hem: lidZ, travel: d.fit.travel, gap: d.fit.skirtGap };
  if (isIceCream(d.starter)) parts.push(...sculptIceCream({ id: d.starter, lid: lidOutline, top: artTop, frame, travel: d.fit.travel, files: models?.iceCream }, d));
  else if (isBurger(d.starter)) parts.push(...sculptBurger(lidOutline, artTop, layers, d));
  else if (d.starter === "macaron") parts.push(...sculptMacaron(lidOutline, artTop, layers, d));
  else if (d.starter) parts.push(...sculpt(d.starter, lidOutline, artTop, shellH, ob.w / 2, wall, d));

  /* ---------- raised colours and lettering, each on its own or thinly over another filament ---------- */
  interface Raised { key: string; name: string; want: string; paths: Paths; z: number; top: number; bev: number; members?: Part["members"]; show: (look: string) => void }
  const stacks: Raised[] = raised.map(({ host: r, paths, members }) => {
    const top = level(r.z + r.h), h = top - r.z;
    // every raised colour gets a soft rounded top edge (flush colours stay flat, level with the top)
    const extra = h - (flush ? inlayD + 0.02 : 0);
    const bev = flush ? (extra > 0.15 ? Math.min(0.5, extra * 0.45) : 0) : d.relief.style === "pop" ? Math.min(0.6, h * 0.45) : Math.min(0.2 + d.relief.bevel * 0.15, h * 0.45);
    return { key: r.piece !== undefined ? `art-${r.idx}-p${r.piece}` : `art-${r.idx}`, name: r.piece !== undefined ? `Colour ${r.idx + 1} piece` : `Colour ${r.idx + 1}`,
      want: r.color, paths, z: r.z, top, bev, show: (look) => members.forEach((m) => { m.color = look; }),
      ...(members.length > 1 && { members: members.map((m) => ({ idx: m.idx, piece: m.piece, paths: m.paths })) }) };
  });
  for (const t of lidTexts) {
    const tt = d.texts.find((x) => x.id === t.id)!;
    const add = (key: string, name: string, want: string, p: Paths, h: number, show: (look: string) => void) =>
      stacks.push({ key: `${key}-${t.id}`, name, want, paths: intersect(p, lidOutline), z: artTop, top: level(artTop + h), bev: 0, show });
    add("txt", `Text “${tt.text.slice(0, 12)}”`, t.color, t.paths, tt.height, (look) => { t.color = look; });
    if (t.halo.length) add("halo", "Text outline", t.haloColor, t.halo, haloH(tt.height), (look) => { t.haloColor = look; });
  }
  const picks = paint && !d.starter ? match(stacks.map((s) => {
    if (!grid) return { want: s.want, options: plainOptions(paint) };
    const h = s.top - s.z, line = s.top < artTop + 0.03 ? artTop : s.top;
    return { want: s.want, options: stackOptions(paint, h, lidColor, grid.depths(line, h)) };
  }), [{ want: lidWant, look: lidPick!.look }]) : null;
  stacks.forEach((s, i) => {
    const pick = picks?.[i], h = s.top - s.z, t = pick?.under ? pick.t : h;
    const common = { stage: "lid" as const, print: true, ...(s.members && { members: s.members }) };
    // the upper filament carries the whole rounding, so the lower one never shows along the edge
    const g = extrudeArtwork(s.paths, t, s.top - t, pick?.under ? Math.min(s.bev, t / 2) : s.bev);
    if (!g) return;
    parts.push({ key: s.key, name: s.name, geo: g, color: pick?.topHex ?? s.want, ...(pick && pick.look !== pick.topHex && { look: pick.look }), ...common });
    if (!pick) return;
    if (pick.under) {
      const core = extrude(s.paths, h - t, s.z);
      if (core) parts.push({ key: `${s.key}-under`, name: `${s.name} (under layer)`, geo: core, color: pick.underHex, ...common });
    }
    s.show(pick.look);
    recipes.push(recipe(s.want, pick, s.name));
  });
  // colours that are the top itself, not raised pieces of their own
  if (lidPick) for (const r of regions) if (r.base && !raiseBase) r.color = lidPick.look;
  if (riser > 0.2) {
    const g = extrude(squareAt(mech, 14, 2, mechA), riser + 0.01, capZ + capH - 0.005, 0);
    if (g) parts.push({ key: "riser", name: "Riser", geo: g, color: lidColor, stage: "lid", print: true });
  }

  const extension = recessed && d.fit.guide
    ? Math.max(0, Math.min(d.fit.guideDepth, lidZ - stroke - floorZ - .6)) : 0;
  const requested = recessed ? extension : d.fit.travel + d.fit.guideDepth;
  const guideH = d.shell.fill || cone ? Math.max(0, Math.min(requested, lidZ - stroke - floorZ - .45)) : requested;
  /* ---------- inner wall: hangs under the top and slides down inside the base ---------- */
  const joinToLid: THREE.BufferGeometry[] = [];
  if (d.fit.guide) {
    // starts right at the edge of the button top and follows its shape all the way round
    const ring = subtract(lidOutline, offset(lidOutline, -d.fit.guideWall));
    const gh = guideH;
    const sh = Math.min(gh, lidZ - (sockTop + d.fit.travel + 0.6));
    // A deep emoji notch can cross the housing. Cut the swept footprint
    // out of one continuous guide to avoid coincident faces at the split.
    const clearance = optimized && sh >= gh
      ? squareAt(mech, dome ? 20 : 17.9, .45, mechA)
      : offset(socketFoot, optimized ? .35 : .8);
    const free = subtract(ring, clearance);
    const g = gh > .05 && area(free) > 0.5 ? extrude(free, gh + 0.05, lidZ - gh, 0) : null;
    if (g) joinToLid.push(g);
    if (!optimized && sh > .3) {
      const overSock = intersect(ring, clearance);
      const short = area(overSock) > .05 ? extrude(overSock, sh + .05, lidZ - sh, 0) : null;
      if (short) joinToLid.push(short);
    }
  }

  /* ---------- keycap / stem plug from the supplied models ---------- */
  if (models) {
    if (dome) {
      const capGeo = place(models.dome, mech[0], mech[1], capZ, d.fit.capScale, mechA);
      if (d.fit.fuse) joinToLid.push(capGeo);
      else parts.push({ key: "cap", name: "Dome keycap", geo: capGeo, color: d.colors.cap, stage: "cap", print: true });
    } else if (!recessed) {
      // top2 turned over: the flat end joins the button top, the chamfered end meets the switch stem.
      // It reaches 0.05 mm into the top so the two print as one solid piece.
      const plug = place(post(stemUp(models.stem)), mech[0], mech[1], capZ + riser + 0.05, d.fit.capScale, mechA);
      if (riser > 0.2) plug.translate(0, 0, -riser); // the riser block fills the gap above it
      joinToLid.push(plug);
    }
    if (optimized) {
      const block = foot([0, 0]);
      const geo = place(mxSocket(block, plateZ, dome, sock, cone ? floor - 1 : 0), mech[0], mech[1], 0, 1, mxAngle(mechA, dome));
      parts.push({ key: "socket", name: "Switch socket (MX clearance)", geo, color: d.colors.shell, stage: "shell", print: true });
    } else if (dome) parts.push({ key: "socket", name: "Switch socket (base)", geo: place(models.socket, mech[0], mech[1], 0, sock, mechA), color: d.colors.shell, stage: "shell", print: true });
    else {
      // socket block with clicker-base2 cut out of it, slab by slab between the file's own heights
      const hole = place(models.slimSocket, mech[0], mech[1], BASE2_Z, sock, mechA);
      const pos = hole.getAttribute("position");
      const zs = [...new Set(Array.from({ length: pos.count }, (_, i) => Math.round(pos.getZ(i) * 1000) / 1000))].sort((a, b) => a - b);
      const block = foot(mech, mechA);
      const slabs: (THREE.BufferGeometry | null)[] = [extrude(block, BASE2_Z, 0, 0)];
      for (let i = 0; i + 1 < zs.length; i++) {
        const z0 = zs[i], z1 = zs[i + 1];
        if (z1 - z0 < 0.01) continue;
        slabs.push(extrude(subtract(block, sliceMesh(hole, (z0 + z1) / 2)), z1 - z0, z0, 0));
      }
      parts.push({ key: "socket", name: "Switch socket (base2)", geo: mergeSimple(slabs.map((g) => (g && g.index ? g.toNonIndexed() : g))), color: d.colors.shell, stage: "shell", print: true });
    }
  }
  if (joinToLid.length) {
    const lid = parts.find((p) => p.key === "lid");
    const riserPart = parts.find((p) => p.key === "riser");
    if (riserPart) { joinToLid.push(riserPart.geo); parts.splice(parts.indexOf(riserPart), 1); }
    if (lid) lid.geo = mergeSimple([lid.geo.index ? lid.geo.toNonIndexed() : lid.geo, ...joinToLid.map((g) => (g.index ? g.toNonIndexed() : g))]);
  }
  if (!fitsLid) warnings.push("The keycap pokes outside the button top — make the shape bigger or move the switch.");

  /* ---------- underside engraving + feet ---------- */
  const under: Paths[] = [];
  // keep engraving and feet on the flat part of the underside
  const profile = isIceCream(d.starter) ? iceShell(d.starter, frame, d.sculpt).relief
    : isBurger(d.starter) ? burgerWall(layers) : d.starter === "macaron" ? macaronWall(layers) : wallProfile(d.starter, shellH, wall, d.sculpt, ob.w / 2);
  // Preserve the socket at its widest corner, including a hand-moved switch.
  const spare = boreRadius - socketReach - .55;
  const taperedPot = isPlant(d.starter) && (d.sculpt.pot === "Classic" || d.sculpt.pot === "Vase");
  const bowl = d.starter === "latte" || d.starter === "bunny" || taperedPot ? {
    depth: Math.max(0, Math.min(spare, d.starter === "latte" ? 7 : 2.8)),
    height: lidZ - stroke - extension - .45, inner: true,
  } : d.starter === "egg" ? {
    depth: (d.sculpt.pan ? .36 : d.sculpt.white === "Round" ? .23 : .11) * boreRadius,
    height: shellH, inner: false,
  } : undefined;
  const taper = Math.max(0, -(profile?.(ob.w / 2, 0, 0) ?? 0)) + (bowl?.depth ?? 0);
  const engraveZone = offset(outline, -Math.max(1.6, bottomRadius(d.shell.softBottom, shellH, wall, floor) + taper + 0.6));
  const underTexts = textGeo.filter((t) => t.surface === "underside").map((t) => mirrorX(t.paths));
  if (d.under.text.trim()) {
    const f = fonts.get(d.under.font);
    if (f) under.push(mirrorX(translate(textPaths(f, d.under.font, d.under.text, d.under.size, 0.3, 0), mech[0], mech[1])));
  }
  for (const p of underTexts) under.push(p);
  let feet: Paths = [];
  if (d.under.feet) {
    const ring = mainContour(offset(outline, -6.5 - taper));
    if (ring) {
      const pts = toPts(ring);
      for (const a of [45, 135, 225, 315]) {
        const ar = (a * Math.PI) / 180;
        let best = pts[0], bd = -Infinity;
        for (const p of pts) { const v = (p[0] - ob.cx) * Math.cos(ar) + (p[1] - ob.cy) * Math.sin(ar); if (v > bd) { bd = v; best = p; } }
        feet = union(feet, circle(best[0], best[1], 4.2, 32));
      }
    }
  }
  let recess = intersect(union(under.flat().length ? union(under.flat()) : [], feet), engraveZone);
  if (area(recess) < 0.05) recess = [];

  /* ---------- shell ---------- */
  // A separate tab keeps the magnet outside the switch socket and allows
  // its pocket to go deeper than the engraving on the main floor.
  const magnet = d.starter === "mushroom" && !d.charm.on && d.sculpt.magnet
    ? circle(0, bounds(cavity)!.w / 2 + wall + 3, 4.15, 96) : [];
  if (magnet.length) {
    const keepOut = offset(magnet, 1.2);
    recess = subtract(recess, keepOut);
    feet = subtract(feet, keepOut);
  }
  const shell = buildShell(outline, {
    bowl,
    inner: d.starter || picture ? cavity : undefined,
    // Overlap the solid outer socket wall slightly so rounding during
    // export cannot leave a slit. Stop .02 mm below the rim to avoid
    // overlapping top faces while leaving the switch and pin bores open.
    fill: floorZ > floor ? { height: floorZ, pocket: offset(socketFoot, -.15)[0] } : undefined,
    height: shellH, wall, floor, texture: d.shell.texture === "custom" && !tile ? "smooth" : d.shell.texture, depth: d.shell.depth,
    period: d.shell.period, twist: d.shell.twist,
    // The slim rim hidden under a capping scoop has room for a small round only.
    soft: frame.hood === undefined ? d.shell.soft : Math.min(d.shell.soft, .6), softBottom: d.shell.softBottom,
    tabPocket: magnet.length ? { contour: magnet[0], depth: 2.1 } : undefined,
    recess, recessDepth: d.under.feet && !under.length ? 0.9 : d.under.depth,
    tile, rows: d.shell.custom.rows, relief: profile, detail: d.shell.detail,
    // The cone surface already leaves a safe wall around the bore and socket.
    radial: isIceCream(d.starter) || isPlant(d.starter), shapedNormals: isPlant(d.starter),
    core: cone ? () => -Infinity : undefined, grain: isIceCream(d.starter) ? .32 : undefined,
    grid: { gap: d.shell.custom.gap, offset: d.shell.custom.offset, shift: d.shell.custom.shift },
    scatter: d.shell.custom.scatter ? { amount: d.shell.custom.amount, spin: d.shell.custom.spin, sizeMix: d.shell.custom.sizeMix, seed: d.shell.custom.seed } : null,
  });
  const shellColor = d.starter === "egg" && d.sculpt.pan ? d.colors.trim : d.colors.shell;
  if (shell) {
    parts.push({ key: "shell", name: "Shell", geo: shell.body, color: shellColor, stage: "shell", print: true });
  }

  /* ---------- keychain charm ---------- */
  let charm: Paths = [];
  if (d.charm.on) {
    // Under a capping scoop the loop hangs from the cone's solid foot, where a
    // key ring stays clear of the moving skirt.
    // On a burger it hangs from the bottom bun, which stands out from the shell.
    const heel = isBurger(d.starter) ? burgerStack(layers) : null;
    const biscuit = d.starter === "macaron" ? macaronStack(layers, d.sculpt) : null;
    const loop = keychain(biscuit ? macaronOutline(layers, d.sculpt) : outline, cavity, d, heel ? heel.bunTop + .4 : biscuit ? biscuit.rest - .3 : shellH, texDepth + (heel ? heel.outer - ob.w / 2 : isIceCream(d.starter) ? .9 : 0), bowl, cone ? floorZ + 5 : 0,
      frame.hood === undefined ? undefined : { top: Math.min(frame.hood - 4.5, floor - .2),
        radius: z => Math.min(...Array.from({ length: 72 }, (_, i) => iceShell("icecream", frame, d.sculpt).radius(z, i * Math.PI / 36))) });
    if (loop) {
      charm = loop.footprint;
      parts.push({ key: "charm", name: "Keychain loop", geo: loop.geo, color: d.colors.charm, stage: "shell", print: true });
    } else warnings.push("The keychain loop cannot attach here. Move it along the wall or reduce the ring size.");
  }

  if (d.partColors || d.partSizes) {
    const center = new THREE.Vector3();
    for (const p of parts) {
      const overrideColor = d.partColors?.[p.key];
      if (overrideColor && !(lidPick && p.key === "lid")) p.color = overrideColor;
      const scale = d.partSizes?.[p.key];
      if (scale && scale !== 1 && p.key.startsWith("sculpt-")) {
        p.geo.computeBoundingBox();
        if (p.geo.boundingBox) {
          p.geo.boundingBox.getCenter(center);
          p.geo.translate(-center.x, -center.y, -center.z);
          p.geo.scale(scale, scale, scale);
          p.geo.translate(center.x, center.y, center.z);
          p.geo.computeBoundingBox();
          p.geo.computeVertexNormals();
        }
      }
    }
  }

  /* ---------- everything else is one filament right through ---------- */
  if (paint) {
    const done = new Set(recipes.length ? parts.filter((p) => p.stage === "support" || (p.stage === "lid" && !d.starter && (p.key === "lid" || !d.partColors?.[p.key]))) : []);
    const rest = parts.filter((p) => p.print && !done.has(p));
    const wants = [...new Set(rest.map((p) => p.color.toLowerCase()))];
    const found = match(wants.map((want) => ({ want, options: plainOptions(paint) })), lidPick ? [{ want: lidWant, look: lidPick.look }] : []);
    for (const p of rest) {
      const want = p.color.toLowerCase(), o = found[wants.indexOf(want)];
      p.color = o.topHex;
      recipes.push(recipe(want, o, p.name));
    }
  }

  const all = union(outline, union(lidOutline, charm));
  const ab = bounds(all) ?? ob;
  const box = new THREE.Box3();
  for (const p of parts) {
    if (!p.print) continue;
    p.geo.computeBoundingBox();
    box.union(p.geo.boundingBox!);
  }
  const topZ = box.max.z;
  if (d.starter) {
    ab.w = Math.max(ab.w, box.max.x - box.min.x);
    ab.h = Math.max(ab.h, box.max.y - box.min.y);
  }
  return {
    parts, outline, lidOutline, cavity, recipes: mergeRecipes(recipes), lidColor: lidPick?.look ?? (paint ? parts.find((p) => p.key === "lid")?.color : undefined) ?? lidWant, regions, texts: textGeo, mech, mechAngle: mechA, socketFoot, charm, feet, magnet, artMap: artGeo?.map ?? null,
    dims: { dome, plateZ, floorZ, guideH: d.fit.guide ? guideH : 0, travel: d.fit.travel, shellH, lidZ, lidT, top: topZ, w: ab.w, d: ab.h }, warnings, notes, grown,
  };
}
