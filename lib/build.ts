import * as THREE from "three";
import type { Font } from "opentype.js";
import {
  type Paths, area, bar, bounds, circle, connect, deepestPoint, edgeDist, extrude, extrudeArtwork, fromSvgPath, inside, intersect,
  mainContour, mergeSimple, mirrorX, offset, rotate, roundRect, smoothPaths, solid, subtract, tidy, transform,
  translate, union, toPts, islands, sliceMesh,
} from "./geom";
import { buildShell, bottomRadius, type TileSampler } from "./shell";
import { bodyOutline } from "./characters";
import { sculpt, starterOutline, wallProfile } from "./sculpt";
import { shapePaths } from "./shapes";
import { textPaths } from "./fonts";
import { colorOf, visibleLayers } from "./colors";
import { recessedLid } from "./recessedLid";
import type { MechModels } from "./models";
import type { Artwork, Design, PieceEdit, TextItem } from "./types";

export type Stage = "shell" | "lid" | "cap" | "switch";
export interface PartBounds {
  min: [number, number, number];
  max: [number, number, number];
  center: [number, number, number];
}
export interface Part {
  key: string;
  name: string;
  geo: THREE.BufferGeometry;
  color: string;
  stage: Stage;
  print: boolean;
  semanticType?: string;
  componentGroup?: string;
  instanceId?: string;
  matchKey?: string;
  bounds?: PartBounds;
  artRef?: { idx: number; piece: number };
  textId?: string;
}

export function computePartBounds(geo: THREE.BufferGeometry): PartBounds | undefined {
  geo.computeBoundingBox();
  const b = geo.boundingBox;
  if (!b || b.isEmpty()) return undefined;
  return {
    min: [b.min.x, b.min.y, b.min.z],
    max: [b.max.x, b.max.y, b.max.z],
    center: [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2],
  };
}

export function enrichPart(part: Part, design: Design, art: Artwork | null): Part {
  const bounds = part.bounds ?? computePartBounds(part.geo);
  const ov = design.elementOverrides?.[part.key];
  const color = ov?.color ?? part.color;
  const print = ov?.hide ? false : part.print;

  const artMatch = part.key.match(/^art-(\d+)(?:-p(\d+))?$/);
  if (artMatch) {
    const idx = Number(artMatch[1]);
    const piece = artMatch[2] !== undefined ? Number(artMatch[2]) : -1;
    const artKey = art ? `${art.source}:${art.twemoji || art.name || art.quantId}` : "unknown";
    return {
      ...part,
      color,
      print,
      bounds,
      artRef: part.artRef ?? { idx, piece },
      semanticType: part.semanticType ?? (piece >= 0 ? "artwork:piece" : "artwork:layer"),
      componentGroup: part.componentGroup ?? "artwork",
      instanceId: part.instanceId ?? (piece >= 0 ? `${idx}:${piece}` : String(idx)),
      matchKey: part.matchKey ?? `art:${artKey}:${idx}`,
    };
  }

  if (part.key.startsWith("txt-") || part.key.startsWith("halo-")) {
    const isHalo = part.key.startsWith("halo-");
    const id = part.key.slice(isHalo ? 5 : 4);
    const surface = design.texts.find((t) => t.id === id)?.surface ?? "lid";
    return {
      ...part,
      color,
      print,
      bounds,
      textId: part.textId ?? id,
      semanticType: part.semanticType ?? (isHalo ? "text:halo" : "text"),
      componentGroup: part.componentGroup ?? (isHalo ? "text-halo" : "text"),
      instanceId: part.instanceId ?? id,
      matchKey: part.matchKey ?? (isHalo ? `text:halo:${surface}` : `text:${surface}`),
    };
  }

  if (part.key.startsWith("sculpt-")) {
    const rest = part.key.slice(7);
    const m = rest.match(/^(.+)-(\d+)$/);
    const group = part.componentGroup ?? (m ? m[1] : rest);
    const inst = part.instanceId ?? (m ? m[2] : "0");
    return {
      ...part,
      color,
      print,
      bounds,
      semanticType: part.semanticType ?? `sculpt:${group}`,
      componentGroup: group,
      instanceId: inst,
      matchKey: part.matchKey ?? `sculpt:${group}`,
    };
  }

  return {
    ...part,
    color,
    print,
    bounds,
    semanticType: part.semanticType ?? `structure:${part.key}`,
    componentGroup: part.componentGroup ?? part.key,
    instanceId: part.instanceId ?? "0",
    matchKey: part.matchKey ?? `structure:${part.key}`,
  };
}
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
  dims: { travel: number; shellH: number; lidZ: number; lidT: number; top: number; w: number; d: number };
  warnings: string[];
  /** friendly notes about automatic fixes */
  notes: string[];
  /** how much the shape was auto-grown (1 = not at all) */
  grown: number;
  feet: Paths;
  magnet: Paths;
  /** picture → mm mapping (see artToMm), null without a flat picture */
  artMap: number[] | null;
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
  const inset = d.fit.guide && !d.shell.skirt ? d.shell.wall + d.fit.skirtGap : 0;
  return d.shape.border + inset;
}

/** Place the traced layers in mm and split them into non-overlapping colour regions. */
export function artInMm(art: Artwork | null, d: Design): ArtGeo | null {
  if (!art || !art.layers.length) return null;
  const px = visibleLayers(art).map((l) => ({ idx: l.idx, p: layerPx(l.d) }));
  if (!px.length) return null;
  const cutout = art.engine === "svg" || art.engine === "vtracer";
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

/** Point where a ray from (cx,cy) at angle a leaves the area. */
function edgeAlong(a: Paths, cx: number, cy: number, ang: number): [number, number] {
  const dx = Math.cos(ang), dy = Math.sin(ang);
  let last: [number, number] = [cx, cy];
  for (let t = 0; t < 400; t += 0.25) {
    const x = cx + dx * t, y = cy + dy * t;
    if (inside(a, x, y)) last = [x, y];
    else if (t > 2 && !inside(a, x + dx, y + dy) && !inside(a, x + dx * 4, y + dy * 4)) break;
  }
  return last;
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
}

const scaleAbout = (a: Paths, k: number, cx: number, cy: number) => transform(a, (x, y) => [cx + (x - cx) * k, cy + (y - cy) * k]);

export function buildModel(inp: BuildInput): Model {
  const { design: d, art, fonts, models, lockedOutline, tile } = inp;
  let artGeo = inp.artGeo;
  const warnings: string[] = [];
  const notes: string[] = [];
  const parts: Part[] = [];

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
  const sockW = dome ? 24 : 15.7 + 2 * BASE2_WALL;
  const foot = (m: [number, number], deg = 0) => squareAt(m, sockW * sock, dome ? 2.4 : 0.8, deg);
  const half = (sockW * sock) / 2;
  // with the inner wall on, the socket must also stay inside the wall, so the wall can run full height all round
  const room = d.fit.guide && !d.shell.skirt ? d.fit.skirtGap + d.fit.guideWall + 0.8 : d.starter ? d.fit.skirtGap : 0;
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
  const recessed = !!d.starter && !dome;
  const capH = dome ? 10 : recessed ? 0 : 4.2;
  const capZ = (dome ? HOUSING_TOP : HOUSING_TOP_B2) + d.fit.seat;
  // The top3 post ends flush with the moving lid. Leave 1.23 mm above
  // its 4.37 mm pocket and add any extra height above the recess.
  const riser = recessed ? 0 : d.shell.extra;
  const lidZ = capZ + capH + riser;
  const lidT = recessed ? Math.max(5.6, d.relief.lid) + d.shell.extra : d.relief.lid;
  if (recessed && capZ - d.fit.travel + 4.35 < HOUSING_TOP_B2 + .04)
    warnings.push("The recessed top may hit the switch housing on a full press. Raise the keycap seat or reduce press travel.");
  // Sculpted buttons slide inside the rim, even without the optional guide.
  const rim = d.starter === "latte" ? 2.6 : d.starter === "macaron" ? -Math.min(2, lidT - .5) : d.starter === "egg" ? -.25 : .5;
  const shellH = d.starter ? lidZ + lidT + rim : lidZ - d.fit.travel;
  const texDepth = d.shell.texture === "smooth" ? 0 : d.shell.depth;

  /* ---------- lid footprint ---------- */
  let lidOutline = lidShape ?? outline;
  if (d.shell.skirt) lidOutline = solid(offset(outline, d.fit.skirtGap + texDepth + 1.6));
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
    ? d.shape.border + (d.shell.skirt ? d.fit.skirtGap + texDepth + 1.6 : 0) : Infinity;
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
  const lidColor = baseIdx >= 0 && art ? colorOf(art, baseIdx) : d.starter === "egg" || d.starter === "mushroom" ? d.colors.shell : d.starter === "macaron" ? d.colors.cream : d.colors.lid;
  const inlayD = Math.min(0.8, lidT - 0.8);
  const lidFoot = squareAt(mech, recessed ? 16.48 : dome ? 18 : 6, recessed ? 1.4 : 2, mechA);
  const fitsLid = area(subtract(lidFoot, lidOutline)) <= (recessed ? .001 : .4);
  if (recessed && !fitsLid) throw new Error("The stem pocket extends outside the top. Centre the switch or enable Auto-grow in Fit.");
  if (recessed && !models) throw new Error("Could not load the recessed stem. Reload the page to retry.");
  const plate = recessed && models
    ? recessedLid(lidOutline, lidZ, lidT, models.recess, mech, mechA, d.fit.capScale)
    : extrude(lidOutline, lidT, lidZ, round);
  if (plate) parts.push({ key: "lid", name: "Button top", geo: plate, color: lidColor, stage: "lid", print: true });
  if (d.relief.style === "inlay" && regions.length) {
    // Slicers give the overlap to the colours listed first in printGroups.
    regions.forEach((r) => { r.z = lidZ + lidT - inlayD; r.h = inlayD + 0.02 + (art?.lift[r.idx] ?? 0) + (r.piece !== undefined ? art?.pieces?.[r.piece]?.lift ?? 0 : 0); });
  }
  if (d.starter) parts.push(...sculpt(d.starter, lidOutline, artTop, shellH, ob.w / 2, wall, d));
  const flush = d.relief.style === "inlay";
  for (const r of regions) {
    if (r.base && !raiseBase) continue; // already there: it is the top
    // every raised colour gets a soft rounded top edge (flush colours stay flat, level with the top)
    const extra = r.h - (flush ? inlayD + 0.02 : 0);
    const bev = flush ? (extra > 0.15 ? Math.min(0.5, extra * 0.45) : 0) : d.relief.style === "pop" ? Math.min(0.6, r.h * 0.45) : Math.min(0.2 + d.relief.bevel * 0.15, r.h * 0.45);
    const g = extrudeArtwork(r.paths, r.h, r.z, bev);
    if (g) parts.push({ key: r.piece !== undefined ? `art-${r.idx}-p${r.piece}` : `art-${r.idx}`, name: r.piece !== undefined ? `Colour ${r.idx + 1} piece` : `Colour ${r.idx + 1}`, geo: g, color: r.color, stage: "lid", print: true });
  }
  for (const t of lidTexts) {
    const tt = d.texts.find((x) => x.id === t.id)!;
    const clip = (p: Paths) => intersect(p, lidOutline);
    const g = extrude(clip(t.paths), tt.height, artTop, 0);
    if (g) parts.push({ key: `txt-${t.id}`, name: `Text “${tt.text.slice(0, 12)}”`, geo: g, color: t.color, stage: "lid", print: true });
    if (t.halo.length) {
      const hg = extrude(clip(t.halo), Math.max(0.4, tt.height * 0.55), artTop, 0);
      if (hg) parts.push({ key: `halo-${t.id}`, name: "Text outline", geo: hg, color: t.haloColor, stage: "lid", print: true });
    }
  }
  if (d.shell.skirt) {
    const inner = offset(outline, d.fit.skirtGap + texDepth);
    const skirt = subtract(lidOutline, inner);
    const sh = d.fit.travel + 1.5;
    const g = extrude(skirt, sh, lidZ - sh, 0);
    if (g) parts.push({ key: "skirt", name: "Cover skirt", geo: g, color: lidColor, stage: "lid", print: true });
  }
  if (riser > 0.2) {
    const g = extrude(squareAt(mech, 14, 2, mechA), riser + 0.01, capZ + capH - 0.005, 0);
    if (g) parts.push({ key: "riser", name: "Riser", geo: g, color: lidColor, stage: "lid", print: true });
  }

  // A recessed lid already runs inside the bore. Its guide needs only
  // the requested extension, with room above the floor at full travel.
  const stroke = Math.max(4.6, d.fit.travel);
  const extension = recessed && d.fit.guide
    ? Math.max(0, Math.min(d.fit.guideDepth, lidZ - stroke - d.under.floor - .6)) : 0;
  /* ---------- inner wall: hangs under the top and slides down inside the base ---------- */
  const joinToLid: THREE.BufferGeometry[] = [];
  if (d.fit.guide) {
    // starts right at the edge of the button top and follows its shape all the way round
    const outer = d.shell.skirt ? offset(cavity, -d.fit.skirtGap) : lidOutline;
    const ring = subtract(outer, offset(outer, -d.fit.guideWall));
    // where the wall passes over the switch socket it stays whole but ends higher, so a full
    // press never reaches the socket: no gaps in the wall
    // Use the same cutter on both halves. Re-cutting with the rounded result
    // can leave tiny slivers where the guide runs alongside the socket.
    const clearance = offset(foot(mech, mechA), 0.8);
    const overSock = intersect(ring, clearance);
    const free = subtract(ring, clearance);
    const gh = recessed ? extension : d.fit.travel + d.fit.guideDepth;
    const g = area(free) > 0.5 ? extrude(free, gh + 0.05, lidZ - gh, 0) : null;
    if (g) joinToLid.push(g);
    const sockTop = dome ? 18 : 10; // top of the socket block in the base
    const sh = Math.min(gh, lidZ - (sockTop + d.fit.travel + 0.6));
    const g2 = area(overSock) > 0.05 && sh > 0.3 ? extrude(overSock, sh + 0.05, lidZ - sh, 0) : null;
    if (g2) joinToLid.push(g2);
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
      const plug = place(stemUp(models.stem), mech[0], mech[1], capZ + riser + 0.05, d.fit.capScale, mechA);
      if (riser > 0.2) plug.translate(0, 0, -riser); // the riser block fills the gap above it
      joinToLid.push(plug);
    }
    if (dome) parts.push({ key: "socket", name: "Switch socket (base)", geo: place(models.socket, mech[0], mech[1], 0, sock, mechA), color: d.colors.shell, stage: "shell", print: true });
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
  const profile = wallProfile(d.starter, shellH, wall, d.sculpt);
  // Preserve the socket at its widest corner, including a hand-moved switch.
  const boreRadius = (bounds(cavity)?.w ?? 0) / 2;
  const spare = boreRadius - Math.max(...toPts(socketFoot[0]).map(([x, y]) => Math.hypot(x, y))) - .55;
  const bowl = d.starter === "latte" || d.starter === "bunny" ? {
    depth: Math.max(0, Math.min(spare, d.starter === "latte" ? 7 : 2.8)),
    height: lidZ - stroke - extension - .45, inner: true,
  } : d.starter === "egg" ? {
    depth: (d.sculpt.pan ? .36 : d.sculpt.white === "Round" ? .23 : .11) * boreRadius,
    height: shellH, inner: false,
  } : undefined;
  const taper = Math.max(0, -(profile?.(0, 0, 0) ?? 0)) + (bowl?.depth ?? 0);
  const engraveZone = offset(outline, -Math.max(1.6, bottomRadius(d.shell.softBottom, shellH, wall, d.under.floor) + taper + 0.6));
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
  const creamBand = d.starter === "macaron" && !d.shell.band;
  const shell = buildShell(outline, {
    bowl,
    inner: d.starter ? cavity : undefined,
    height: shellH, wall, floor: d.under.floor, texture: d.shell.texture === "custom" && !tile ? "smooth" : d.shell.texture, depth: d.shell.depth,
    period: d.shell.period, twist: d.shell.twist, soft: d.shell.soft, softBottom: d.shell.softBottom,
    band: d.shell.band ? d.shell.bandHeight : creamBand ? d.sculpt.filling : 0,
    tabPocket: magnet.length ? { contour: magnet[0], depth: 2.1 } : undefined,
    recess, recessDepth: d.under.feet && !under.length ? 0.9 : d.under.depth,
    tile, rows: d.shell.custom.rows, relief: profile,
  });
  const shellColor = d.starter === "egg" && d.sculpt.pan ? d.colors.trim : d.colors.shell;
  if (shell) {
    parts.push({ key: "shell", name: "Shell", geo: shell.body, color: shellColor, stage: "shell", print: true });
    if (shell.band) parts.push({ key: "band", name: creamBand ? "Filling rim" : "Accent band", geo: shell.band, color: creamBand ? d.colors.cream : d.colors.band, stage: "shell", print: true });
  }

  /* ---------- keychain charm ---------- */
  let charm: Paths = [];
  if (d.charm.on) {
    const ang = (d.charm.angle * Math.PI) / 180;
    const atFoot = bowl ? bowl.depth * Math.max(0, 1 - d.charm.lift * (shellH - d.charm.thick - .4) / bowl.height) ** 1.85 : 0;
    const [px, py] = edgeAlong(atFoot ? offset(outline, -atFoot) : outline, ob.cx, ob.cy, ang);
    const dir: [number, number] = [Math.cos(ang), Math.sin(ang)];
    const R = d.charm.ring, out = R + texDepth + 0.6, c: [number, number] = [px + dir[0] * out, py + dir[1] * out];
    const hole = Math.min(d.charm.hole, R - 1.2);
    charm = union(circle(c[0], c[1], R, 56), bar([px - dir[0] * 2.5, py - dir[1] * 2.5], c, R * 1.3));
    charm = subtract(subtract(charm, circle(c[0], c[1], hole, 48)), cavity);
    const th = Math.min(d.charm.thick, shellH - 1);
    // lift: 0 = sits on the bed, 1 = flush with the top of the shell (minus the skirt)
    const zTop = shellH - (d.shell.skirt ? d.fit.travel + 2.2 : 0.4) - th;
    const z = Math.max(0, Math.min(zTop, zTop * d.charm.lift));
    const g = extrude(charm, th, z, 0.5);
    if (g) parts.push({ key: "charm", name: "Keychain loop", geo: g, color: d.colors.charm, stage: "shell", print: true });
    if (z > 0.5) notes.push("The raised keychain loop needs a little support under it when printing.");
  }

  const all = union(outline, union(lidOutline, charm));
  const ab = bounds(all) ?? ob;
  const box = new THREE.Box3();
  for (let i = 0; i < parts.length; i++) {
    parts[i] = enrichPart(parts[i], d, art);
    if (parts[i].geo.boundingBox) box.union(parts[i].geo.boundingBox!);
  }
  const topZ = box.max.z;
  if (d.starter) {
    ab.w = Math.max(ab.w, box.max.x - box.min.x);
    ab.h = Math.max(ab.h, box.max.y - box.min.y);
  }
  return {
    parts, outline, lidOutline, cavity, lidColor, regions, texts: textGeo, mech, mechAngle: mechA, socketFoot, charm, feet, magnet, artMap: artGeo?.map ?? null,
    dims: { travel: d.fit.travel, shellH, lidZ, lidT, top: topZ, w: ab.w, d: ab.h }, warnings, notes, grown,
  };
}
