import * as THREE from "three";
import type { Font } from "opentype.js";
import {
  type Paths, area, bar, bounds, circle, connect, deepestPoint, extrude, fromSvgPath, inside, intersect,
  mainContour, mergeSimple, mirrorX, offset, rotate, roundRect, smoothPaths, solid, subtract, tidy, transform,
  translate, union, toPts, islands,
} from "./geom";
import { buildShell, type TileSampler } from "./shell";
import { shapePaths } from "./shapes";
import { textPaths } from "./fonts";
import { colorOf } from "./colors";
import { heightOf, type MechModels } from "./models";
import type { Artwork, Design, PieceEdit, TextItem } from "./types";

export type Stage = "shell" | "lid" | "cap" | "switch";
export interface Part { key: string; name: string; geo: THREE.BufferGeometry; color: string; stage: Stage; print: boolean }
export interface Region { idx: number; color: string; paths: Paths; z: number; h: number; /** index into art.pieces when this is a single edited piece */ piece?: number }
export interface Model {
  parts: Part[];
  outline: Paths;      // footprint of the shell
  lidOutline: Paths;   // footprint of the button top
  cavity: Paths;
  regions: Region[];   // artwork colours on the lid (2D preview uses these)
  texts: { id: string; paths: Paths; halo: Paths; color: string; haloColor: string; surface: TextItem["surface"] }[];
  mech: [number, number];
  socketFoot: Paths;
  charm: Paths;
  dims: { shellH: number; lidZ: number; lidT: number; top: number; w: number; d: number };
  warnings: string[];
  /** friendly notes about automatic fixes */
  notes: string[];
  /** how much the shape was auto-grown (1 = not at all) */
  grown: number;
  feet: Paths;
  /** picture → mm mapping (see artToMm), null without a flat picture */
  artMap: number[] | null;
}

// Mechanism heights (mm, from the supplied models and an MX-style switch)
const SWITCH_SEAT = 12;   // top of the 14 mm switch hole inside the socket
const HOUSING_TOP = 18.6; // top of the switch housing
const STEM_TOP = 22.2;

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

/** Place the traced layers in mm and split them into non-overlapping colour regions. */
export function artInMm(art: Artwork | null, d: Design): ArtGeo | null {
  if (!art || !art.layers.length) return null;
  const px = art.layers.map((l) => ({ idx: l.idx, p: layerPx(l.d) }));
  const sil0 = px[0].p;
  const b = bounds(sil0);
  if (!b) return null;
  const s = d.shape;
  const traced = s.id === "traced";
  const box = traced ? Math.max(4, s.size - 2 * s.border) : s.size * 0.68 * s.artScale;
  const k = box / Math.max(b.w, b.h);
  const r = (s.artRot * Math.PI) / 180, cs = Math.cos(r), sn = Math.sin(r);
  const ox = traced ? 0 : s.artX, oy = traced ? 0 : s.artY;
  const f = (x: number, y: number): [number, number] => {
    const X = (x - b.cx) * k, Y = (y - b.cy) * k;
    return [X * cs - Y * sn + ox, X * sn + Y * cs + oy];
  };
  const mm = px.map((l) => ({ idx: l.idx, p: transform(l.p, f) }));
  const regions = mm.map((l, i) => ({ idx: l.idx, paths: i < mm.length - 1 ? subtract(l.p, mm[i + 1].p) : l.p }))
    .map((r0) => ({ ...r0, paths: tidy(r0.paths, 0.12) }))
    .filter((r0) => area(r0.paths) > 0.05);
  return { regions, silhouette: mm[0].p, map: [b.cx, b.cy, k, cs, sn, ox, oy, 1, 0, 0] };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
function place(g: THREE.BufferGeometry, x: number, y: number, z: number, sxy = 1) {
  const c = g.clone();
  if (sxy !== 1) c.scale(sxy, sxy, 1);
  c.translate(x, y, z);
  return c;
}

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

/** Visual-only switch (not exported). The lower body is the supplied clicker-base2 model. */
function switchParts(x: number, y: number, stem: string, models: MechModels | null): Part[] {
  const B2_FLANGE = 7.79; // height of base2's top flange underside above its bottom
  const lowerTop = models ? SWITCH_SEAT + (heightOf(models.slimSocket) - B2_FLANGE) : SWITCH_SEAT + 1;
  const lower = models
    ? models.slimSocket.clone().translate(0, 0, SWITCH_SEAT - B2_FLANGE)
    : mergeSimple([new THREE.BoxGeometry(13.9, 13.9, 5).translate(0, 0, SWITCH_SEAT - 2.5), new THREE.BoxGeometry(15.6, 15.6, 1).translate(0, 0, SWITCH_SEAT + 0.5)]);
  const th = Math.max(0.5, HOUSING_TOP - lowerTop);
  const top = new THREE.CylinderGeometry(11.6 / Math.SQRT2, 15.4 / Math.SQRT2, th, 4, 1).rotateY(Math.PI / 4).rotateX(Math.PI / 2)
    .translate(0, 0, lowerTop + th / 2);
  const pins = mergeSimple([
    new THREE.CylinderGeometry(0.6, 0.6, 3.3, 8).rotateX(Math.PI / 2).translate(-3.8, 2.5, SWITCH_SEAT - 6.6),
    new THREE.CylinderGeometry(0.6, 0.6, 3.3, 8).rotateX(Math.PI / 2).translate(2.5, 5, SWITCH_SEAT - 6.6)]);
  const cross = mergeSimple([
    new THREE.BoxGeometry(4.1, 1.3, STEM_TOP - HOUSING_TOP).translate(0, 0, (STEM_TOP + HOUSING_TOP) / 2),
    new THREE.BoxGeometry(1.2, 4.1, STEM_TOP - HOUSING_TOP).translate(0, 0, (STEM_TOP + HOUSING_TOP) / 2),
    new THREE.BoxGeometry(7, 5.4, 0.6).translate(0, 0, HOUSING_TOP + 0.3),
  ]);
  const toNI = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g);
  const body = mergeSimple([toNI(lower), toNI(top)]).translate(x, y, 0);
  return [
    { key: "sw-body", name: "Switch", geo: body, color: "#1d1d22", stage: "switch", print: false },
    { key: "sw-pins", name: "Switch pins", geo: pins.translate(x, y, 0), color: "#c9a24a", stage: "switch", print: false },
    { key: "sw-stem", name: "Switch stem", geo: cross.translate(x, y, 0), color: stem, stage: "switch", print: false },
  ];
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

  /* ---------- silhouette ---------- */
  let outline: Paths;
  if (d.shape.lock && lockedOutline) outline = lockedOutline;
  else if (d.shape.id === "traced") {
    if (artGeo) {
      let o = offset(artGeo.silhouette, d.shape.border);
      o = connect(o, Math.max(3, d.shape.border * 1.6));
      o = smoothPaths(solid(o), 0.5, Math.round(d.shape.smooth * 3));
      o = tidy(o, 1.2);
      outline = solid(o);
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
  const foot = (m: [number, number]) => roundRect(m[0], m[1], 24 * sock, 24 * sock, 2.4);
  const fits = (cav: Paths, m: [number, number]) => cav.length > 0 && area(subtract(foot(m), offset(cav, 0.05))) <= 0.4;
  const place0 = (cav: Paths): [number, number] => {
    const c: [number, number] = cav.length ? deepestPoint(cav) : [ob.cx, ob.cy];
    return d.mech.auto ? c : [c[0] + d.mech.x, c[1] + d.mech.y];
  };
  let mech = place0(cavity);
  let grown = 1;
  if (!fits(cavity, mech) && d.fit.autoGrow) {
    // 1) a hand-placed switch slides back towards the roomiest spot
    if (!d.mech.auto && cavity.length) {
      const c = deepestPoint(cavity);
      for (let t = 0.1; t <= 1.001; t += 0.1) {
        const m: [number, number] = [mech[0] + (c[0] - mech[0]) * t, mech[1] + (c[1] - mech[1]) * t];
        if (fits(cavity, m)) { mech = m; notes.push("The switch was nudged back inside the shell."); break; }
      }
    }
    // 2) still too tight: grow the whole shape
    if (!fits(cavity, mech)) {
      const cx = ob.cx, cy = ob.cy;
      const at = (k: number) => {
        const o = scaleAbout(outline, k, cx, cy), cav = solid(offset(o, -wall));
        const c: [number, number] = cav.length ? deepestPoint(cav) : [cx, cy];
        return { o, cav, m: c };
      };
      let lo = 1, hi = 1, hit = null as ReturnType<typeof at> | null;
      for (let i = 0; i < 16 && !hit; i++) { lo = hi; hi *= 1.08; const r = at(hi); if (fits(r.cav, r.m)) hit = r; }
      if (hit) {
        for (let i = 0; i < 4; i++) { const mid = (lo + hi) / 2, r = at(mid); if (fits(r.cav, r.m)) { hi = mid; hit = r; } else lo = mid; }
        grown = hi;
        outline = hit.o; cavity = hit.cav; mech = hit.m; ob = bounds(outline)!;
        if (artGeo) artGeo = {
          silhouette: scaleAbout(artGeo.silhouette, grown, cx, cy),
          regions: artGeo.regions.map((r) => ({ ...r, paths: scaleAbout(r.paths, grown, cx, cy) })),
          map: [...artGeo.map.slice(0, 7), grown, cx, cy],
        };
        notes.push(`Grown to ${Math.max(ob.w, ob.h).toFixed(0)} mm so the switch fits inside.`);
      }
    }
  }
  const socketFoot = foot(mech);
  if (!fits(cavity, mech))
    warnings.push("The switch socket doesn't fit inside this shape. Turn on “Auto-grow” in Fit, make it bigger, or use a thinner wall.");

  const dome = d.mech.kind === "dome";
  const capH = dome ? 10 : 4.2;
  const capZ = HOUSING_TOP + d.fit.seat;
  const riser = d.shell.extra;
  const lidZ = capZ + capH + riser;
  const lidT = d.relief.lid;
  const shellH = lidZ - d.fit.travel;
  const texDepth = d.shell.texture === "smooth" ? 0 : d.shell.depth;

  /* ---------- lid footprint ---------- */
  let lidOutline = outline;
  if (d.shell.skirt) lidOutline = solid(offset(outline, d.fit.skirtGap + texDepth + 1.6));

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
  const artClip = offset(lidOutline, -Math.max(0, d.relief.inset));
  const artTop = lidZ + lidT;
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
      if (!mine.length) { regions.push({ idx: r.idx, color, paths: p, z: artTop, h }); return; }
      // single pieces that were edited are cut out and built on their own
      const rest: Paths = [];
      for (const isl of islands(p)) {
        let hit: { e: PieceEdit; n: number } | null = null;
        for (const x of mine) { const [mx, my] = artToMm(artGeo!.map, x.e.x, x.e.y); if (inside(isl, mx, my)) hit = x; }
        if (!hit) { rest.push(...isl); continue; }
        if (hit.e.hide) continue;
        regions.push({ idx: r.idx, piece: hit.n, color: hit.e.color ?? color, paths: isl, z: artTop, h: h + (hit.e.lift ?? 0) });
      }
      if (rest.length) regions.push({ idx: r.idx, color, paths: rest, z: artTop, h });
    });
  }

  /* ---------- lid ---------- */
  const lidColor = d.colors.lid;
  const inlayD = Math.min(0.8, lidT - 0.8);
  if (d.relief.style === "inlay" && regions.length) {
    const artUnion = union(regions.flatMap((r) => r.paths));
    const ring = subtract(lidOutline, artUnion);
    const plate = mergeSimple([extrude(lidOutline, lidT - inlayD, lidZ, 0), extrude(ring, inlayD, lidZ + lidT - inlayD, 0)]);
    parts.push({ key: "lid", name: "Button top", geo: plate, color: lidColor, stage: "lid", print: true });
    regions.forEach((r) => { r.z = lidZ + lidT - inlayD; r.h = inlayD + (art?.lift[r.idx] ?? 0) + (r.piece !== undefined ? art?.pieces?.[r.piece]?.lift ?? 0 : 0); });
  } else {
    const plate = extrude(lidOutline, lidT, lidZ, Math.min(d.relief.bevel, lidT * 0.3));
    if (plate) parts.push({ key: "lid", name: "Button top", geo: plate, color: lidColor, stage: "lid", print: true });
  }
  for (const r of regions) {
    const g = extrude(r.paths, r.h, r.z, d.relief.style === "pop" ? Math.min(0.35, r.h * 0.3) : 0);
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
    const g = extrude(roundRect(mech[0], mech[1], 14, 14, 2), riser + 0.01, capZ + capH - 0.005, 0);
    if (g) parts.push({ key: "riser", name: "Riser", geo: g, color: lidColor, stage: "lid", print: true });
  }

  /* ---------- keycap / stem from the supplied models ---------- */
  if (models) {
    const capGeo = place(dome ? models.dome : models.stem, mech[0], mech[1], capZ, d.fit.capScale);
    parts.push({ key: "cap", name: dome ? "Dome keycap" : "Stem plug", geo: capGeo, color: d.colors.cap, stage: d.fit.fuse ? "lid" : "cap", print: true });
    parts.push({ key: "socket", name: "Switch socket", geo: place(models.socket, mech[0], mech[1], 0, sock), color: d.colors.shell, stage: "shell", print: true });
  }
  const lidFootCheck = roundRect(mech[0], mech[1], dome ? 18 : 6, dome ? 18 : 6, 2);
  if (area(subtract(lidFootCheck, lidOutline)) > 0.4) warnings.push("The keycap pokes outside the button top — make the shape bigger or move the switch.");

  /* ---------- underside engraving + feet ---------- */
  const under: Paths[] = [];
  const engraveZone = offset(outline, -1.6);
  const underTexts = textGeo.filter((t) => t.surface === "underside").map((t) => mirrorX(t.paths));
  if (d.under.text.trim()) {
    const f = fonts.get(d.under.font);
    if (f) under.push(mirrorX(translate(textPaths(f, d.under.font, d.under.text, d.under.size, 0.3, 0), mech[0], mech[1])));
  }
  for (const p of underTexts) under.push(p);
  let feet: Paths = [];
  if (d.under.feet) {
    const ring = mainContour(offset(outline, -6.5));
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
  const shell = buildShell(outline, {
    height: shellH, wall, floor: d.under.floor, texture: d.shell.texture === "custom" && !tile ? "smooth" : d.shell.texture, depth: d.shell.depth,
    period: d.shell.period, twist: d.shell.twist, soft: d.shell.soft,
    band: d.shell.band ? d.shell.bandHeight : 0,
    recess, recessDepth: d.under.feet && !under.length ? 0.9 : d.under.depth,
    tile, rows: d.shell.custom.rows,
  });
  const shellColor = d.colors.shell;
  if (shell) {
    parts.push({ key: "shell", name: "Shell", geo: shell.body, color: shellColor, stage: "shell", print: true });
    if (shell.band) parts.push({ key: "band", name: "Accent band", geo: shell.band, color: d.colors.band, stage: "shell", print: true });
  }

  /* ---------- keychain charm ---------- */
  let charm: Paths = [];
  if (d.charm.on) {
    const ang = (d.charm.angle * Math.PI) / 180;
    const [px, py] = edgeAlong(outline, ob.cx, ob.cy, ang);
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

  parts.push(...switchParts(mech[0], mech[1], d.colors.stem, models));

  const all = union(outline, union(lidOutline, charm));
  const ab = bounds(all) ?? ob;
  const topZ = parts.reduce((m, p) => { p.geo.computeBoundingBox(); return Math.max(m, p.geo.boundingBox!.max.z); }, 0);
  return {
    parts, outline, lidOutline, cavity, regions, texts: textGeo, mech, socketFoot, charm, feet, artMap: artGeo?.map ?? null,
    dims: { shellH, lidZ, lidT, top: topZ, w: ab.w, d: ab.h }, warnings, notes, grown,
  };
}
