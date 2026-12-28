import * as THREE from "three";
import { type Paths, type Pt, SC, toPts, offset, mainContour, resample, isOuter, triangulateAll } from "./geom";
import { easeAlong, isWallPattern, MAX_ASPECT, MAX_OVERHANG, outwardRoom, WALL_PATTERNS, type WallPattern } from "./wallPatterns";

/** Surface textures that can be sculpted into the outside wall of the shell. */
export type Texture =
  | "smooth" | "fluted" | "scallop" | "swirl" | "rings" | "knurl"
  | "bubbles" | "bricks" | "quilt" | "zigzag" | "waves" | "pleats" | "custom" | WallPattern;

export const TEXTURES: { id: Texture; label: string; hint: string }[] = [
  { id: "smooth", label: "Smooth", hint: "Plain & clean" },
  { id: "fluted", label: "Ribs", hint: "Vertical ribs" },
  { id: "scallop", label: "Scallops", hint: "Round scallops" },
  { id: "swirl", label: "Swirl", hint: "Twisting ribs" },
  { id: "rings", label: "Rings", hint: "Stacked rings" },
  { id: "knurl", label: "Diamonds", hint: "Diamond grip" },
  { id: "bubbles", label: "Bubbles", hint: "Polka dots" },
  { id: "bricks", label: "Bricks", hint: "Tiny wall" },
  { id: "quilt", label: "Quilt", hint: "Quilted puffs" },
  { id: "zigzag", label: "Zigzag", hint: "Zigzag ribs" },
  { id: "waves", label: "Waves", hint: "Rolling waves" },
  { id: "pleats", label: "Pleats", hint: "Sharp folds" },
  ...(Object.keys(WALL_PATTERNS) as WallPattern[]).map((id) => ({ id, label: WALL_PATTERNS[id].label, hint: WALL_PATTERNS[id].hint })),
  { id: "custom", label: "Your own", hint: "Upload, word or artwork" },
];

/** A height sampler over one tile (u, v in 0..1, v = 0 at the bottom). */
export type TileSampler = ((u: number, v: number) => number) & { aspect: number };

const fr = (x: number) => x - Math.floor(x);
const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const tri = (x: number) => 1 - Math.abs(2 * fr(x) - 1);

/**
 * Texture height in 0..1 for around-coordinate u (periods) and up-coordinate v (periods).
 * `wall` is the whole wall in periods, for patterns that vary from one repeat to the next.
 */
export function texture(kind: Texture, u: number, v: number, twist: number, tile?: TileSampler | null, wall = { around: 4, rows: 2 }): number {
  if (isWallPattern(kind)) return WALL_PATTERNS[kind].height(u, v, wall);
  switch (kind) {
    case "custom": return tile ? tile(fr(u), fr(v)) : 0;
    case "smooth": return 0;
    case "fluted": return Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * u), 0.7);
    case "scallop": { const t = 2 * fr(u) - 1; return Math.sqrt(Math.max(0, 1 - t * t)); }
    case "swirl": return Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * (u + twist * v)), 0.7);
    case "rings": return 0.5 + 0.5 * Math.cos(2 * Math.PI * v);
    case "knurl": { const a = fr(u + v), b = fr(u - v); return 1 - 2 * Math.max(Math.abs(a - 0.5), Math.abs(b - 0.5)); }
    case "bubbles": {
      const row = Math.floor(v), du = fr(u + (row % 2) * 0.5) - 0.5, dv = fr(v) - 0.5;
      const d = Math.hypot(du, dv * 0.866) / 0.36;
      return Math.sqrt(Math.max(0, 1 - d * d));
    }
    case "bricks": {
      const row = Math.floor(v), du = fr(u + (row % 2) * 0.5), dv = fr(v);
      const g = 0.09;
      const e = Math.min(du, 1 - du) * 2.2, f = Math.min(dv, 1 - dv);
      return sstep(0, g, Math.min(e, f));
    }
    case "quilt": return Math.sin(Math.PI * fr(u)) * Math.sin(Math.PI * fr(v));
    case "zigzag": return Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * (u + 0.35 * tri(v))), 0.8);
    case "waves": return 0.5 + 0.5 * Math.cos(2 * Math.PI * (v + 0.22 * Math.sin(2 * Math.PI * u)));
    case "pleats": return tri(u);
  }
}
/** Textures whose shape changes with height need many rings. */
const VARIES_UP: Texture[] = ["custom", "swirl", "rings", "knurl", "bubbles", "bricks", "quilt", "zigzag", "waves"];

export interface ShellOpts {
  height: number;
  wall: number;
  inner?: Paths;
  /** Round vessels narrow below the lowest moving surface. */
  bowl?: { depth: number; height: number; inner: boolean };
  floor: number;
  /** Raised interior around the socket, leaving the original underside intact. */
  fill?: { height: number; pocket: Pt[] };
  texture: Texture;
  depth: number;     // mm the texture stands proud
  period: number;    // mm between repeats
  twist: number;     // swirl turns over the height
  soft: number;      // radius of the rounded top edge
  /** radius of the rounded bottom edge (defaults to soft) */
  softBottom?: number;
  rolledLip?: boolean; // soften the inside edge and carry the cup profile up to the rim
  band?: number;     // height of a separately coloured top band (0 = none)
  /** polygons cut up into the underside (engraving, feet dimples) */
  recess?: Paths;
  recessDepth?: number;
  /** Isolated pocket in solid material outside the hollow bore. */
  tabPocket?: { contour: Pt[]; depth: number };
  /** Change the outer profile in mm, preserving the bore. */
  relief?: (x: number, y: number, z: number, nx: number, ny: number) => number;
  /** Furthest inward relief at a height, where the shell is solid below its bore. */
  core?: (z: number) => number;
  /** Move the wall straight out from the centre. Deep tapers need this, as
   * the facets of a round outline would fan its normals into folds. */
  radial?: boolean;
  /** Include the slope around the circumference of a sculpted wall. */
  shapedNormals?: boolean;
  /** Mesh spacing for fine moulded relief (mm). */
  grain?: number;
  /** custom pattern tile + how many rows of it up the wall (0 = keep the tile square) */
  tile?: TileSampler | null;
  rows?: number;
  /** Cover only this many rows along one edge. Leave it out to cover the whole wall. */
  lining?: { at: "top" | "bottom"; rows: number } | null;
  /** mesh detail 1..5: higher keeps small patterns crisp */
  detail?: number;
  /** scatter the custom tile at random spots instead of a lined-up grid */
  scatter?: Scatter | null;
  /** lined-up grid: mm of plain wall between tiles, and every other column (or row) shifted by this share of a tile */
  grid?: { gap: number; offset: number; shift: "cols" | "rows" };
}

export interface Scatter {
  /** 0..1 share of the wall a lined-up grid would cover */
  amount: number;
  /** random rotation either way, in degrees */
  spin: number;
  /** 0..1 how much stamps vary in size */
  sizeMix: number;
  seed: number;
}

/** Small seeded random generator (mulberry32). */
function rng(seed: number) {
  let a = (Math.floor(seed * 9973) ^ 0x9e3779b9) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Height sampler over the unrolled wall (s = mm around, z = mm up) with copies of the tile
 * at random, evenly spread spots. Overlapping copies merge (the higher one wins).
 * `keep` is how far copies stay from the top and bottom, as a share of their height.
 */
export function scatterSampler(L: number, H: number, w: number, tile: TileSampler, o: Scatter, keep = 0.3): (s: number, z: number) => number {
  const rand = rng(o.seed || 1);
  const h = w * tile.aspect;
  const n = Math.max(1, Math.min(1500, Math.round(Math.max(0.02, o.amount) * (L * H) / (w * h))));
  type St = { x: number; z: number; c: number; sn: number; sw: number; sh: number; r: number };
  const st: St[] = [];
  const wrap = (d: number) => d - L * Math.round(d / L);
  for (let k = 0; k < n; k++) {
    const sc = 1 - Math.min(1, o.sizeMix) * 0.55 * rand();
    const sw = w * sc, sh = h * sc;
    const m = Math.min(H / 2, sh * keep);
    // best of a few candidates: the one farthest from the stamps already placed
    let best: [number, number] = [0, 0], bestD = -1;
    for (let t = 0; t < 10; t++) {
      const x = rand() * L, z = m + rand() * Math.max(0, H - 2 * m);
      let d = Infinity;
      for (const q of st) d = Math.min(d, Math.hypot(wrap(x - q.x), z - q.z) - q.r);
      if (d > bestD) { bestD = d; best = [x, z]; }
    }
    const a = ((rand() * 2 - 1) * o.spin * Math.PI) / 180;
    st.push({ x: best[0], z: best[1], c: Math.cos(a), sn: Math.sin(a), sw, sh, r: Math.hypot(sw, sh) / 2 });
  }
  // bucket the stamps on a grid so each lookup checks only nearby ones
  const R = Math.max(...st.map((q) => q.r));
  const nx = Math.max(1, Math.floor(L / R)), nz = Math.max(1, Math.ceil(H / R));
  const cw = L / nx, ch = H / nz;
  const cells: St[][] = Array.from({ length: nx * nz }, () => []);
  for (const q of st) {
    const i0 = Math.floor((q.x - q.r) / cw), i1 = Math.floor((q.x + q.r) / cw);
    const j0 = Math.max(0, Math.floor((q.z - q.r) / ch)), j1 = Math.min(nz - 1, Math.floor((q.z + q.r) / ch));
    const seen = new Set<number>();
    for (let i = i0; i <= i1; i++) {
      const ii = ((i % nx) + nx) % nx;
      if (seen.has(ii)) continue;
      seen.add(ii);
      for (let j = j0; j <= j1; j++) cells[j * nx + ii].push(q);
    }
  }
  return (s, z) => {
    const i = ((Math.floor(s / cw) % nx) + nx) % nx, j = Math.max(0, Math.min(nz - 1, Math.floor(z / ch)));
    let v = 0;
    for (const q of cells[j * nx + i]) {
      const dx = wrap(s - q.x), dz = z - q.z;
      if (dx * dx + dz * dz > q.r * q.r) continue;
      const u = (dx * q.c + dz * q.sn) / q.sw + 0.5, t = (-dx * q.sn + dz * q.c) / q.sh + 0.5;
      if (u <= 0 || u >= 1 || t <= 0 || t >= 1) continue;
      const e = tile(u, t);
      if (e > v) v = e;
    }
    return v;
  };
}

/**
 * Mesh spacing (mm) for a pattern whose features repeat every `feature` mm. Higher detail
 * puts more points across each repeat, so shrinking the pattern keeps it sharp.
 */
export function meshStep(detail: number, feature: number) {
  const k = Math.max(0, Math.min(4, Math.round(detail) - 1));
  const per = [10, 14, 24, 40, 64][k], min = [0.35, 0.3, 0.15, 0.1, 0.07][k];
  return Math.max(min, Math.min(0.45, feature / per));
}

type V3 = [number, number, number];
const reps0 = (L: number, period: number) => Math.max(3, Math.round(L / Math.max(1.2, period)));

/**
 * Earcut drops points that round onto a straight line, but the wall still has
 * them, which leaves a pinhole. Pair up the edges and fill any left over.
 */
function closeCap(faces: number[][], loops: [number, number][][]) {
  const total = loops.reduce((n, loop) => n + loop.length, 0);
  const open = new Set<number>();
  const cross = (a: number, b: number) => { if (!open.delete(b * total + a)) open.add(a * total + b); };
  for (const [a, b, c] of faces) { cross(a, b); cross(b, c); cross(c, a); }
  let first = 0;
  loops.forEach((loop) => {
    const n = loop.length;
    // A border edge belongs to one face, whichever way that face runs.
    for (let i = 0; i < n; i++) {
      const a = first + i, b = first + (i + 1) % n;
      if (open.delete(a * total + b) || open.delete(b * total + a)) continue;
      open.add(-(a * total + b) - 1);
    }
    first += n;
  });
  if (!open.size) return faces;
  // What remains are runs of border points beside the one long edge that
  // replaced them. Walk each run and fan it from that edge.
  const next = new Map<number, number[]>();
  const link = (a: number, b: number) => next.set(a, [...next.get(a) ?? [], b]);
  const long: [number, number][] = [];
  for (const key of open) {
    if (key < 0) { const k = -key - 1, a = Math.floor(k / total), b = k % total; link(a, b); link(b, a); }
    else long.push([Math.floor(key / total), key % total]);
  }
  const out = faces.slice();
  for (const [a, b] of long) for (const start of next.get(a) ?? []) {
    const run = [start];
    for (let from = a; run[run.length - 1] !== b;) {
      const at = run[run.length - 1], step = next.get(at)?.find((v) => v !== from);
      if (step === undefined || step === a) break;
      from = at;
      run.push(step);
    }
    if (run[run.length - 1] !== b) continue;
    for (let i = 0; i + 1 < run.length; i++) out.push([a, run[i], run[i + 1]]);
    break;
  }
  return out;
}

class Mesh {
  pos: number[] = [];
  // The outer wall is emitted first. Leave the remaining faces (caps, inner
  // wall, engravings) with their own hard-edged face normals.
  outerNormals: number[] = [];
  tri(a: V3, b: V3, c: V3) { this.pos.push(...a, ...b, ...c); }
  quad(a: V3, b: V3, c: V3, d: V3, flip = false) {
    if (flip) { this.tri(a, c, b); this.tri(a, d, c); } else { this.tri(a, b, c); this.tri(a, c, d); }
  }
  /** Fill a flat polygon (with holes) at height z, facing up or down. */
  cap(contour: [number, number][], holes: [number, number][][], z: number, up: boolean) {
    const all = [...contour, ...holes.flat()];
    const faces = closeCap(holes.length > 1 ? triangulateAll(contour, holes) : THREE.ShapeUtils.triangulateShape(vectors(contour), holes.map(vectors)), [contour, ...holes]);
    const turn = ([i, j, k]: number[]) => {
      const a = all[i], b = all[j], c = all[k];
      return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    };
    // Earcut winds every face the same way. Read the direction from the whole
    // cap, as a sliver whose corners round onto one line has none of its own.
    const cz = faces.reduce((sum, face) => sum + turn(face), 0);
    for (const [i, j, k] of faces) {
      const a = all[i], b = all[j], c = all[k];
      const P = (p: [number, number]): V3 => [p[0], p[1], z];
      if ((cz > 0) === up) this.tri(P(a), P(b), P(c)); else this.tri(P(a), P(c), P(b));
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.computeVertexNormals();
    g.attributes.normal.array.set(this.outerNormals);
    return g;
  }
}

const vectors = (ring: [number, number][]) => ring.map(([x, y]) => new THREE.Vector2(x, y));
const snap = (v: number) => Math.round(v * SC) / SC;

/** How far a quarter-round of radius r has come in at height z above where it starts. */
const roundIn = (r: number, z: number) => (z >= r || r <= 0 ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - z) * (r - z))));

/**
 * The bottom edge can round much more than the top: below the floor the shell is solid, so the curve only
 * has to leave enough wall where the hollow starts.
 */
export function bottomRadius(want: number, height: number, wall: number, floor: number) {
  const room = Math.max(0.2, wall - 0.8);
  let lo = 0, hi = Math.max(0, Math.min(want, height / 2.2));
  if (roundIn(hi, floor) <= room) return hi;
  for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (roundIn(m, floor) <= room) lo = m; else hi = m; }
  return lo;
}

/**
 * Hollow shell: textured outer wall, smooth inner wall, a floor and an
 * open top. Built as one closed solid (or two stacked solids with a band).
 */
export function buildShell(outline: Paths, o: ShellOpts): { body: THREE.BufferGeometry; band: THREE.BufferGeometry | null; inner: Paths } | null {
  let main = mainContour(outline);
  if (!main) return null;
  const inner0 = mainContour(o.inner ?? offset([main], -o.wall));
  if (!inner0) return null;

  const H = snap(o.height); // Match the rounded ring heights to avoid a duplicate top row.
  const r = Math.max(0, Math.min(o.soft, o.wall * 0.7, H / 4));
  const rb = bottomRadius(o.softBottom ?? o.soft, H, o.wall, o.floor);
  const custom = o.texture === "custom" && o.tile;
  const textured = o.texture !== "smooth" && o.depth > 0;
  const pattern = isWallPattern(o.texture) ? WALL_PATTERNS[o.texture] : null;
  if (pattern) {
    // Rounding the rim pulls a sharp point in past its own sides, which folds
    // the wall and leaves holes. Blunt points to about a nozzle width here, and
    // `within` below eases the rounding where the outline is still narrow.
    main = mainContour(offset(offset([main], -0.4), 0.4)) ?? main;
  }
  // the smallest repeat on the wall decides how fine the mesh has to be; a picture tile has
  // finer features than its own width, so it counts as half as wide
  const feature = custom ? Math.min(o.period, o.period * o.tile!.aspect) * (o.scatter ? 1 - Math.min(1, o.scatter.sizeMix) * 0.55 : 1) / 2 : o.period * (pattern?.fine ?? 1);
  let step = textured ? meshStep(o.detail ?? 2, feature) * (!pattern ? 1 : pattern.fine <= 0.3 ? 0.5 : 0.75) : o.grain ?? 0.45;
  // keep the wall under ~300k quads (about 600k triangles)
  const mp = toPts(main);
  const L0 = mp.reduce((acc, p, i) => acc + Math.hypot(mp[(i + 1) % mp.length][0] - p[0], mp[(i + 1) % mp.length][1] - p[1]), 0);
  if (textured) step = Math.max(step, Math.sqrt((L0 * H) / 3e5));
  const ring = resample(main, Math.min(0.45, step), textured ? 8000 : 1100);
  const N = ring.length;
  // arc length + outward normals (ring is CCW, so outward is to the right)
  const s: number[] = [0], nrm: [number, number][] = [];
  for (let i = 1; i <= N; i++) s.push(s[i - 1] + Math.hypot(ring[i % N][0] - ring[i - 1][0], ring[i % N][1] - ring[i - 1][1]));
  const L = s[N];
  for (let i = 0; i < N; i++) {
    const p = ring[(i + N - 1) % N], q = ring[(i + 1) % N];
    const tx = q[0] - p[0], ty = q[1] - p[1], l = Math.hypot(tx, ty) || 1;
    const [x, y] = ring[i], r = Math.hypot(x, y) || 1;
    nrm.push(o.radial ? [x / r, y / r] : [ty / l, -tx / l]);
  }
  // A lined-up custom tile sits in a cell that is the tile plus the gap.
  const gp = custom && !o.scatter && o.grid ? o.grid : { gap: 0, offset: 0, shift: "cols" as const };
  const gap = Math.max(0, gp.gap), off = Math.max(0, Math.min(1, gp.offset));
  let reps = reps0(L, custom ? o.period + gap : o.period);
  // shifted columns need an even count, or the last column clashes with the first at the seam
  if (custom && off > 0 && gp.shift === "cols" && reps % 2) {
    const want = L / (o.period + gap);
    reps = reps - 1 < 2 || Math.abs(reps + 1 - want) < Math.abs(reps - 1 - want) ? reps + 1 : reps - 1;
  }
  const cellW = L / reps, tileW = Math.max(0.5, cellW - gap);
  const lining = textured ? o.lining : null;
  // A lining is made of whole rows in their own proportions, clear of the rounded edge.
  const rowH = custom ? tileW * o.tile!.aspect + gap : cellW * (pattern?.up ?? 0.9);
  const clear = !lining || pattern?.rim && lining.at === "top" ? 0 : lining.at === "top" ? r : rb;
  const upReps = lining ? Math.max(1, Math.min(Math.round(lining.rows), Math.floor((H - clear) / rowH)))
    : custom ? Math.max(1, o.rows && o.rows > 0 ? Math.round(o.rows) : Math.round(H / Math.max(1.2, rowH)))
    : Math.max(1, Math.round(H / (pattern ? Math.max(0.75, o.period * pattern.up) : Math.max(1.2, o.period * 0.9))));
  const tall = lining ? Math.min(H - clear, upReps * rowH) : H;
  const lo = !lining ? 0 : lining.at === "top" ? H - clear - tall : clear, hi = lo + tall;
  const rowAt = (z: number) => ((z - lo) / tall) * upReps;
  // The free edge of a lining ends in a short slope. Its underside needs a
  // gentler one, unless the pattern is propped up below.
  const ledge = pattern ? 0.25 : Math.max(0.6, 1.5 * o.depth);
  const ends = (z: number) => !lining ? 1 : z <= lo || z >= hi ? 0 : lining.at === "top" ? sstep(0, ledge, z - lo) : sstep(0, 0.35, hi - z);
  const scat = custom && o.scatter ? scatterSampler(L, tall, o.period, o.tile!, o.scatter, lining ? 0.5 : 0.3) : null;
  const cellH = tall / upReps;
  const gu = Math.min(0.9, gap / cellW), gv = Math.min(0.9, gap / cellH);
  const gridAt = (u: number, v: number) => {
    if (off > 0) { if (gp.shift === "cols") v += (Math.floor(u) & 1) * off; else u += (Math.floor(v) & 1) * off; }
    const tu = (fr(u) - gu / 2) / (1 - gu), tv = (fr(v) - gv / 2) / (1 - gv);
    return tu <= 0 || tu >= 1 || tv <= 0 || tv >= 1 ? 0 : o.tile!(tu, tv);
  };
  const lined = custom && !scat && (gap > 0 || off > 0);
  const fadeLen = Math.max(0.9, r + 0.4), fadeB = Math.max(0.9, rb + 0.4);

  // ring heights: dense if the texture changes going up, plus rounded-edge steps
  const zs = new Set<number>([0, H]);
  const varies = !!o.bowl || !!lining || ((pattern || VARIES_UP.includes(o.texture)) && o.depth > 0) || !!o.relief;
  const dz = varies ? Math.min(textured ? step : o.grain ?? 0.4, H / 30) : H / 2;
  // Plain wall above or below a lining needs no extra rings.
  const plain = (z: number) => !!lining && !o.bowl && !o.relief && (z < lo - dz || z > hi + dz);
  for (let z = 0; z < H; z += dz) if (!plain(z)) zs.add(snap(z));
  const innerRadius = o.rolledLip ? Math.max(0, Math.min(1.05, o.wall - r - .32, r)) : 0;
  const bevelSteps = 12;
  for (let k = 1; k <= bevelSteps; k++) {
    const a = 1 - Math.cos((k / bevelSteps) * Math.PI / 2);
    if (innerRadius > .1) zs.add(snap(H - innerRadius * a));
    zs.add(snap(rb * a)); zs.add(snap(H - r * a));
  }
  if (!varies && o.depth > 0) for (let k = 0; k <= 6; k++) { zs.add(snap((fadeB * k) / 6)); zs.add(snap(H - (fadeLen * k) / 6)); }
  const split = o.band && o.band > 0.3 && o.band < H - 2 ? snap(H - o.band) : null;
  if (split !== null) zs.add(split);
  const Z = [...zs].filter((z) => z >= 0 && z <= H).sort((a, b) => a - b);

  const inset = (z: number) => roundIn(rb, z) + roundIn(r, H - z);
  // Icing bends over the rim in one round sweep. Everything else fades out below it.
  const sweep = Math.min(H / 2, r + Math.min(o.depth, 1.2));
  const overRim = (z: number) => { const t = Math.max(0, 1 - (H - z) / sweep); return Math.sqrt(Math.max(0, 1 - t * t)); };
  const fade = (z: number) => sstep(0, fadeB, z) * (pattern?.rim ? overRim(z) : sstep(0, fadeLen, H - z));
  const waist = (x: number, y: number, z: number): V3 => {
    const lower = o.bowl ? Math.max(0, 1 - z / o.bowl.height) : 0;
    const ratio = o.bowl && lower ? 1 - o.bowl.depth * lower ** 1.85 / Math.hypot(x, y) : 1;
    return [snap(x * ratio), snap(y * ratio), z];
  };
  // How far the rounded edges can come in before they meet the other side.
  const within = pattern ? outwardRoom(ring, nrm.map(([x, y]) => [-x, -y]), Math.max(r, rb) / 0.9) : null;
  // Patterns with a gentler underside, worked out one column at a time below.
  const eased = new Map<number, Float32Array>();
  const outerAt = (i: number, z: number, plain = false): V3 => {
    const [x, y] = ring[i], [nx, ny] = nrm[i];
    let d = 0;
    if (pattern) d += plain ? 0 : eased.get(z)?.[i] ?? 0;
    else if (textured && ends(z) > 0) d += o.depth * (scat ? scat(s[i], z - lo) : lined ? gridAt((s[i] / L) * reps, rowAt(z)) : texture(o.texture, (s[i] / L) * reps, rowAt(z), o.twist / upReps, o.tile)) * fade(z) * ends(z);
    d -= within ? Math.min(inset(z), within[i] * 0.9) : inset(z);
    if (o.relief) {
      const shift = o.relief(x, y, z, nx, ny);
      // Outward detailing fades near the bevel. A taper continues to the
      // foot, but must leave at least 1.2 mm around the hollow interior.
      d += shift > 0 ? shift * (o.rolledLip ? sstep(0, fadeB, z) : fade(z)) : Math.max(shift, o.core?.(z) ?? 1.2 - o.wall + inset(Math.max(z, o.floor)));
    }
    return waist(x + nx * d, y + ny * d, z);
  };
  if (pattern && textured) {
    const deep = Math.min(o.depth, o.period * MAX_ASPECT);
    const room = easeAlong(outwardRoom(ring, nrm, deep / 0.9), ring);
    const wall = { around: reps, rows: upReps, lining: lining?.at };
    let below = new Float32Array(N), last = ring.map((_, i) => outerAt(i, 0, true));
    let from = 0;
    for (const z of Z) {
      const now = new Float32Array(N), bare = ring.map((_, i) => outerAt(i, z, true));
      // Look between the rings as well, or each slope starts at the nearest
      // ring and slanted edges come out rippled.
      const parts = Math.max(1, Math.min(4, Math.ceil((z - from) / 0.07)));
      for (let i = 0; i < N; i++) {
        // The bare wall may already lean out here, which leaves less for the pattern.
        const lean = (bare[i][0] - last[i][0]) * nrm[i][0] + (bare[i][1] - last[i][1]) * nrm[i][1];
        const rise = Math.max(0, MAX_OVERHANG * (z - from) - Math.max(0, lean)) / parts;
        const u = (s[i] / L) * reps, most = Math.min(deep, room[i] * 0.9);
        let d = below[i];
        for (let k = 1; k <= parts; k++) {
          const at = from + ((z - from) * k) / parts;
          const shown = fade(at) * ends(at);
          d = Math.min(d + rise, shown > 0 ? pattern.height(u, rowAt(at), wall) * shown * most : 0);
        }
        now[i] = d;
      }
      eased.set(z, now);
      below = now; last = bare; from = z;
    }
  }
  const outerNormal = (i: number, z: number): V3 => {
    const nz = z < H / 2
      ? (rb > 0 ? -Math.max(0, 1 - z / rb) : 0)
      : (r > 0 ? Math.max(0, 1 - (H - z) / r) : 0);
    const radial = Math.sqrt(Math.max(0, 1 - nz * nz));
    return [nrm[i][0] * radial, nrm[i][1] * radial, nz];
  };

  // Keep the exact sliding clearance on straight bores. Resampling can
  // cut across a tight turn or introduce collinear points on the rim.
  const innerRing = o.inner && !o.bowl?.inner ? toPts(inner0) : resample(inner0, 0.6, 900);
  const rd = Math.min(o.recessDepth ?? 0.6, o.floor - 0.4);
  const recess = rd > .1 && o.recess ? o.recess.slice() : [];
  if (o.tabPocket) recess.push(o.tabPocket.contour);
  const depthAt = (p: Pt[]) => p === o.tabPocket?.contour ? o.tabPocket.depth : rd;

  const solid = (z0: number, z1: number, bottom: "full" | "annulus") => {
    const m = new Mesh();
    const levels = Z.filter((z) => z >= z0 - 1e-6 && z <= z1 + 1e-6);
    const rows = levels.map((z) => ring.map((_, i) => outerAt(i, z)));
    // Follow the actual moulded profile at each height for soft highlights.
    const smooth = o.texture === "smooth" && (o.relief || o.bowl) ? rows.map((row, k) => row.map((_, i): V3 => {
      const p = rows[Math.max(0, k - 1)][i], q = rows[Math.min(rows.length - 1, k + 1)][i];
      if (o.shapedNormals) {
        const a = row[(i + N - 1) % N], b = row[(i + 1) % N];
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = q[2] - p[2];
        const nx = dy * dz, ny = -dx * dz, nz = dx * (q[1] - p[1]) - dy * (q[0] - p[0]);
        const len = Math.hypot(nx, ny, nz) || 1;
        return [nx / len, ny / len, nz / len];
      }
      const [nx, ny] = nrm[i];
      const dz = q[2] - p[2], slope = (p[0] - q[0]) * nx + (p[1] - q[1]) * ny;
      const l = Math.hypot(dz, slope) || 1;
      return [nx * dz / l, ny * dz / l, slope / l];
    })) : null;
    for (let k = 0; k < rows.length - 1; k++)
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        const [a, b, c, d] = [rows[k][i], rows[k][j], rows[k + 1][j], rows[k + 1][i]];
        // Split a patterned square along its edges, or slanted ones print as a saw.
        const low = eased.get(levels[k]), high = eased.get(levels[k + 1]);
        if (low && high && Math.abs(low[j] - high[i]) < Math.abs(low[i] - high[j])) { m.tri(a, b, d); m.tri(b, c, d); }
        else m.quad(a, b, c, d);
        if (smooth) {
          m.outerNormals.push(...smooth[k][i], ...smooth[k][j], ...smooth[k+1][j], ...smooth[k][i], ...smooth[k+1][j], ...smooth[k+1][i]);
        } else if (o.texture === "smooth") {
          const a = outerNormal(i, levels[k]), b = outerNormal(j, levels[k]);
          const c = outerNormal(j, levels[k + 1]), d = outerNormal(i, levels[k + 1]);
          m.outerNormals.push(...a, ...b, ...c, ...a, ...c, ...d);
        }
      }
    const ring2 = (row: V3[]) => row.map((p) => [p[0], p[1]] as [number, number]);
    const fl = Math.max(z0, Math.min(o.floor, z1));
    // The cavity starts as a socket pocket and widens to the full
    // interior at the deck. Either section can cross the colour split.
    const fill = o.fill;
    const iz0 = bottom === "full" ? fl : z0;
    const innerAt = (z: number): V3[] => innerRing.map(([x, y]) => {
      if (innerRadius > .1 && H - z < innerRadius) {
        const factor = 1 + roundIn(innerRadius, Math.max(0, H - z)) / Math.hypot(x, y);
        return [snap(x * factor), snap(y * factor), z];
      }
      return o.bowl?.inner ? waist(x, y, z) : [snap(x), snap(y), z];
    });
    const low = fill && iz0 < fill.height ? toPts(fill.pocket) : null;
    const floorRing = low ?? ring2(innerAt(iz0));
    const start = low && fill ? Math.min(fill.height, z1) : iz0;
    if (low) {
      for (let i = 0; i < low.length; i++) {
        const a = low[i], b = low[(i + 1) % low.length];
        m.quad([...a, iz0], [...b, iz0], [...b, start], [...a, start], true);
      }
      if (start < z1) m.cap(ring2(innerAt(start)), [low.slice().reverse()], start, true);
    }
    let inside = low && start === z1 ? low.map(([x, y]): V3 => [x, y, z1]) : innerAt(start);
    const innerLevels = o.bowl?.inner ? levels.filter(z => z > start && z < z1 && (z < o.bowl!.height || (innerRadius > .1 && z >= H - innerRadius - .001))) : [];
    for (const level of start < z1 ? [...innerLevels, z1] : []) {
      const next = innerAt(level);
      for (let i = 0; i < inside.length; i++) {
        const j = (i + 1) % inside.length;
        m.quad(inside[i], inside[j], next[j], next[i], true);
      }
      inside = next;
    }
    const IR = ring2(inside);
    // top annulus
    m.cap(ring2(rows[rows.length - 1]), [IR.slice().reverse()], z1, true);
    if (bottom === "annulus") {
      m.cap(ring2(rows[0]), [floorRing.slice().reverse()], z0, false);
    } else {
      // inner floor facing up
      m.cap(floorRing, [], fl, true);
      // underside, with optional recesses
      if (recess.length) {
        const outers = recess.filter(isOuter), holes = recess.filter((p) => !isOuter(p));
        const P = (p: Pt[]) => p.map((q) => [q.X / SC, q.Y / SC] as [number, number]);
        m.cap(ring2(rows[0]), outers.map(P), z0, false);
        for (const h of holes) m.cap(P(h), [], z0, false); // islands inside letters
        // recess walls face into the cut (left side of each contour)
        for (const c of recess) {
          const pts = P(c), ceiling = z0 + depthAt(c);
          for (let i = 0; i < pts.length; i++) {
            const a = pts[i], b = pts[(i + 1) % pts.length];
            m.quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], ceiling], [a[0], a[1], ceiling], true);
          }
        }
        // recess ceilings (facing down)
        for (const p of outers) {
          const own = holes.filter((h) => inside1(p, h[0]));
          m.cap(P(p), own.map(P), z0 + depthAt(p), false);
        }
      } else m.cap(ring2(rows[0]), [], z0, false);
    }
    return m.geometry();
  };

  const body = split === null ? solid(0, H, "full") : solid(0, split, "full");
  const band = split === null ? null : solid(split, H, "annulus");
  return { body, band, inner: [inner0] };
}

function inside1(poly: Pt[], q: Pt) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.Y > q.Y) !== (b.Y > q.Y) && q.X < ((b.X - a.X) * (q.Y - a.Y)) / (b.Y - a.Y) + a.X) c = !c;
  }
  return c;
}
