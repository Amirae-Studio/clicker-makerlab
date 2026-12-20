import * as THREE from "three";
import { type Paths, type Pt, SC, offset, mainContour, resample, isOuter } from "./geom";

/** Surface textures that can be sculpted into the outside wall of the shell. */
export type Texture =
  | "smooth" | "fluted" | "scallop" | "swirl" | "rings" | "knurl"
  | "bubbles" | "bricks" | "quilt" | "zigzag" | "waves" | "pleats" | "custom";

export const TEXTURES: { id: Texture; label: string; hint: string }[] = [
  { id: "smooth", label: "Silky", hint: "Plain & clean" },
  { id: "fluted", label: "Fluted", hint: "Vertical ribs" },
  { id: "scallop", label: "Petal", hint: "Round scallops" },
  { id: "swirl", label: "Swirl", hint: "Twisting ribs" },
  { id: "rings", label: "Ripple", hint: "Stacked rings" },
  { id: "knurl", label: "Knurl", hint: "Diamond grip" },
  { id: "bubbles", label: "Bubbles", hint: "Polka dots" },
  { id: "bricks", label: "Bricks", hint: "Tiny wall" },
  { id: "quilt", label: "Pillow", hint: "Quilted puffs" },
  { id: "zigzag", label: "Chevron", hint: "Zigzag ribs" },
  { id: "waves", label: "Ocean", hint: "Rolling waves" },
  { id: "pleats", label: "Pleats", hint: "Sharp folds" },
  { id: "custom", label: "Your own", hint: "Upload, word or artwork" },
];

/** A height sampler over one tile (u, v in 0..1, v = 0 at the bottom). */
export type TileSampler = ((u: number, v: number) => number) & { aspect: number };

const fr = (x: number) => x - Math.floor(x);
const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const tri = (x: number) => 1 - Math.abs(2 * fr(x) - 1);

/** Texture height in 0..1 for around-coordinate u (periods) and up-coordinate v (periods). */
export function texture(kind: Texture, u: number, v: number, twist: number, tile?: TileSampler | null): number {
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
  floor: number;
  texture: Texture;
  depth: number;     // mm the texture stands proud
  period: number;    // mm between repeats
  twist: number;     // swirl turns over the height
  soft: number;      // radius of the rounded top edge
  /** radius of the rounded bottom edge (defaults to soft) */
  softBottom?: number;
  band: number;      // height of a separately coloured top band (0 = none)
  /** polygons cut up into the underside (engraving, feet dimples) */
  recess?: Paths;
  recessDepth?: number;
  /** extra outward relief (mm) at a point of the outer wall: emboss */
  relief?: (x: number, y: number, z: number, nx: number, ny: number) => number;
  /** custom pattern tile + how many rows of it up the wall (0 = keep the tile square) */
  tile?: TileSampler | null;
  rows?: number;
}

type V3 = [number, number, number];
const reps0 = (L: number, period: number) => Math.max(3, Math.round(L / Math.max(1.2, period)));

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
    const v2 = contour.map(([x, y]) => new THREE.Vector2(x, y));
    const h2 = holes.map((h) => h.map(([x, y]) => new THREE.Vector2(x, y)));
    const all = [...contour, ...holes.flat()];
    const faces = THREE.ShapeUtils.triangulateShape(v2, h2);
    for (const [i, j, k] of faces) {
      const a = all[i], b = all[j], c = all[k];
      const cz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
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
  const main = mainContour(outline);
  if (!main) return null;
  const inner0 = mainContour(offset([main], -o.wall));
  if (!inner0) return null;

  const ring = resample(main, 0.45, 1100);
  const N = ring.length;
  // arc length + outward normals (ring is CCW, so outward is to the right)
  const s: number[] = [0], nrm: [number, number][] = [];
  for (let i = 1; i <= N; i++) s.push(s[i - 1] + Math.hypot(ring[i % N][0] - ring[i - 1][0], ring[i % N][1] - ring[i - 1][1]));
  const L = s[N];
  for (let i = 0; i < N; i++) {
    const p = ring[(i + N - 1) % N], q = ring[(i + 1) % N];
    const tx = q[0] - p[0], ty = q[1] - p[1], l = Math.hypot(tx, ty) || 1;
    nrm.push([ty / l, -tx / l]);
  }
  const H = snap(o.height); // Match the rounded ring heights to avoid a duplicate top row.
  const reps = reps0(L, o.period);
  const custom = o.texture === "custom" && o.tile;
  const upReps = custom
    ? Math.max(1, o.rows && o.rows > 0 ? Math.round(o.rows) : Math.round(H / Math.max(1.2, (L / reps0(L, o.period)) * o.tile!.aspect)))
    : Math.max(1, Math.round(H / Math.max(1.2, o.period * 0.9)));
  const r = Math.max(0, Math.min(o.soft, o.wall * 0.7, H / 4));
  const rb = bottomRadius(o.softBottom ?? o.soft, H, o.wall, o.floor);
  const fadeLen = Math.max(0.9, r + 0.4), fadeB = Math.max(0.9, rb + 0.4);

  // ring heights: dense if the texture changes going up, plus rounded-edge steps
  const zs = new Set<number>([0, H]);
  const varies = (VARIES_UP.includes(o.texture) && o.depth > 0) || !!o.relief;
  const dz = varies ? Math.min(custom ? 0.3 : 0.4, H / 30) : H / 2;
  for (let z = 0; z < H; z += dz) zs.add(snap(z));
  const bevelSteps = 12;
  for (let k = 1; k <= bevelSteps; k++) {
    const a = 1 - Math.cos((k / bevelSteps) * Math.PI / 2);
    zs.add(snap(rb * a)); zs.add(snap(H - r * a));
  }
  if (!varies && o.depth > 0) for (let k = 0; k <= 6; k++) { zs.add(snap((fadeB * k) / 6)); zs.add(snap(H - (fadeLen * k) / 6)); }
  const split = o.band > 0.3 && o.band < H - 2 ? snap(H - o.band) : null;
  if (split !== null) zs.add(split);
  const Z = [...zs].filter((z) => z >= 0 && z <= H).sort((a, b) => a - b);

  const inset = (z: number) => roundIn(rb, z) + roundIn(r, H - z);
  const fade = (z: number) => sstep(0, fadeB, z) * sstep(0, fadeLen, H - z);
  const outerAt = (i: number, z: number): V3 => {
    const [x, y] = ring[i], [nx, ny] = nrm[i];
    let d = 0;
    if (o.depth > 0 && o.texture !== "smooth") d += o.depth * texture(o.texture, (s[i] / L) * reps, (z / H) * upReps, o.twist / upReps, o.tile) * fade(z);
    if (o.relief) d += o.relief(x, y, z, nx, ny) * fade(z);
    d -= inset(z);
    return [snap(x + nx * d), snap(y + ny * d), z];
  };
  const outerNormal = (i: number, z: number): V3 => {
    const nz = z < H / 2
      ? (rb > 0 ? -Math.max(0, 1 - z / rb) : 0)
      : (r > 0 ? Math.max(0, 1 - (H - z) / r) : 0);
    const radial = Math.sqrt(Math.max(0, 1 - nz * nz));
    return [nrm[i][0] * radial, nrm[i][1] * radial, nz];
  };

  const innerRing = resample(inner0, 0.6, 900);
  const recess = o.recess && o.recess.length ? o.recess : null;
  const rd = Math.min(o.recessDepth ?? 0.6, o.floor - 0.4);

  const solid = (z0: number, z1: number, bottom: "full" | "annulus") => {
    const m = new Mesh();
    const levels = Z.filter((z) => z >= z0 - 1e-6 && z <= z1 + 1e-6);
    const rows = levels.map((z) => ring.map((_, i) => outerAt(i, z)));
    for (let k = 0; k < rows.length - 1; k++)
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        m.quad(rows[k][i], rows[k][j], rows[k + 1][j], rows[k + 1][i]);
        if (o.texture === "smooth" && !o.relief) {
          const a = outerNormal(i, levels[k]), b = outerNormal(j, levels[k]);
          const c = outerNormal(j, levels[k + 1]), d = outerNormal(i, levels[k + 1]);
          m.outerNormals.push(...a, ...b, ...c, ...a, ...c, ...d);
        }
      }
    const ring2 = (row: V3[]) => row.map((p) => [p[0], p[1]] as [number, number]);
    const fl = Math.max(z0, Math.min(o.floor, z1));
    // inner wall (faces inward) from floor (or z0) to z1
    const iz0 = bottom === "full" ? fl : z0;
    const IR = innerRing.map(([x, y]) => [snap(x), snap(y)] as [number, number]);
    const In = innerRing.length;
    for (let i = 0; i < In; i++) {
      const j = (i + 1) % In;
      m.quad([IR[i][0], IR[i][1], iz0], [IR[j][0], IR[j][1], iz0], [IR[j][0], IR[j][1], z1], [IR[i][0], IR[i][1], z1], true);
    }
    // top annulus
    m.cap(ring2(rows[rows.length - 1]), [IR.slice().reverse()], z1, true);
    if (bottom === "annulus") {
      m.cap(ring2(rows[0]), [IR.slice().reverse()], z0, false);
    } else {
      // inner floor facing up
      m.cap(IR, [], fl, true);
      // underside, with optional recesses
      if (recess && rd > 0.1) {
        const outers = recess.filter(isOuter), holes = recess.filter((p) => !isOuter(p));
        const P = (p: Pt[]) => p.map((q) => [q.X / SC, q.Y / SC] as [number, number]);
        m.cap(ring2(rows[0]), outers.map(P), z0, false);
        for (const h of holes) m.cap(P(h), [], z0, false); // islands inside letters
        // recess walls face into the cut (left side of each contour)
        for (const c of recess) {
          const pts = P(c);
          for (let i = 0; i < pts.length; i++) {
            const a = pts[i], b = pts[(i + 1) % pts.length];
            m.quad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z0 + rd], [a[0], a[1], z0 + rd], true);
          }
        }
        // recess ceilings (facing down)
        for (const p of outers) {
          const own = holes.filter((h) => inside1(p, h[0]));
          m.cap(P(p), own.map(P), z0 + rd, false);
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
