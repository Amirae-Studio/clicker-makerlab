/**
 * Wall patterns drawn from small height functions. buildShell keeps them
 * printable: it props up steep undersides and flattens them in tight creases.
 */
export type WallPattern =
  | "honeycomb" | "weave" | "scales" | "knit" | "waffle" | "cubes"
  | "facets" | "hearts" | "stars" | "daisies" | "drip";

/** The wall as the pattern sees it, in whole repeats. */
interface Wall { around: number; rows: number }

interface Pattern {
  label: string;
  hint: string;
  /** height of one row, as a share of the repeat around the wall */
  up: number;
  /** smallest repeat (mm) at which the shape still reads */
  size: number;
  /** finest detail, as a share of the repeat. Decides how fine the mesh is. */
  fine: number;
  /** Height 0..1. u counts repeats around the wall, v counts rows from the bottom. */
  height: (u: number, v: number, wall: Wall) => number;
}

const fr = (x: number) => x - Math.floor(x);
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** A soft shoulder: 0 on the edge, 1 once d is r inside it. */
const puff = (d: number, r: number) => { const t = clamp(d / r); return t * (2 - t); };

/** Repeatable randomness. Columns wrap, so the last one meets the first. */
function noise(i: number, j: number, around: number) {
  let h = (Math.imul(((i % around) + around) % around + 1, 374761393) + Math.imul(j + 7, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Offset from the centre of a staggered cell, both in repeats. */
function staggered(u: number, v: number, up: number): [number, number] {
  const row = Math.floor(v);
  return [fr(u + (row & 1) * 0.5) - 0.5, (v - row - 0.5) * up];
}

/** Distance inside a heart about 1.2 wide and 1.1 tall, with its tip on the origin. */
function insideHeart(x: number, y: number) {
  x = Math.abs(x);
  if (x + y > 1) return Math.SQRT2 / 4 - Math.hypot(x - 0.25, y - 0.75);
  const k = Math.max(x + y, 0) / 2;
  return Math.sign(y - x) * Math.min(Math.hypot(x, y - 1), Math.hypot(x - k, y - k));
}

/** Low-poly corner: a wobbly grid point with its own height. */
function corner(i: number, j: number, around: number): [number, number, number] {
  // Any three neighbours are one low, one middle and one high corner, so every
  // face tilts and catches the light differently.
  const column = ((i % around) + around) % around - Math.floor(j / 2);
  const level = (((column - j) % 3) + 3) % 3;
  return [
    i + (j & 1) * 0.5 + (noise(i, j * 3, around) - 0.5) * 0.5,
    j + (noise(i, j * 3 + 1, around) - 0.5) * 0.5,
    level * 0.36 + noise(i, j * 3 + 2, around) * 0.28,
  ];
}

const HEX = Math.sqrt(3) / 2;

export const WALL_PATTERNS: Record<WallPattern, Pattern> = {
  honeycomb: {
    label: "Honeycomb", hint: "Little hexagons", up: HEX, size: 5, fine: 0.6,
    height(u, v) {
      // Two rows of centres reach any point; the nearer one owns it.
      const j = Math.round(v - 0.5);
      let edge = 0;
      for (const row of [j - 1, j, j + 1]) {
        const x = Math.abs(fr(u + (row & 1) * 0.5) - 0.5), y = Math.abs(v - 0.5 - row) * HEX;
        edge = Math.max(edge, 0.5 - Math.max(x, x / 2 + y * HEX));
      }
      return smooth(0.03, 0.13, edge);
    },
  },
  weave: {
    label: "Basket", hint: "Over and under", up: 1, size: 7, fine: 0.5,
    height(u, v) {
      const x = fr(u) * 2, y = fr(v) * 2;
      const across = (t: number) => Math.sqrt(clamp(1 - Math.pow(2 * fr(t) - 1, 4)));
      // A strand is highest where it crosses over its neighbour.
      const over = (along: number, lane: number) => 0.5 + 0.5 * Math.cos(Math.PI * (along - 0.5 + lane));
      const flat = across(y) * (0.12 + 0.88 * over(x, Math.floor(y)));
      const upright = across(x) * (0.12 + 0.88 * over(y, Math.floor(x) + 1));
      return Math.max(flat, upright);
    },
  },
  scales: {
    label: "Scales", hint: "Overlapping tips", up: 0.5, size: 6, fine: 0.5,
    height(u, v) {
      // Tips point up, so every ledge faces the ceiling and prints cleanly.
      for (let row = Math.floor(v) - 1; ; row++) {
        const x = fr(u + (row & 1) * 0.5) - 0.5, y = (v - row) * 0.5;
        const tip = Math.sqrt(0.25 - x * x);
        if (y < tip || row > v + 1) return clamp(0.05 + 0.95 * (y + 0.5)) * (1 - 0.25 * smooth(0.07, 0, tip - y));
      }
    },
  },
  knit: {
    label: "Knit", hint: "Cosy jumper", up: 0.7, size: 6, fine: 0.4,
    height(u, v) {
      const x = Math.abs(2 * fr(u) - 1), q = 2 * fr(v - 0.75 * x) - 1;
      return Math.sqrt(clamp(1 - q * q)) * Math.sqrt(clamp(1 - Math.pow(2 * x - 1, 4)));
    },
  },
  waffle: {
    label: "Waffle", hint: "Square pockets", up: 1, size: 5, fine: 0.5,
    height(u, v) {
      const bar = (t: number) => 1 - smooth(0.13, 0.27, 0.5 - Math.abs(fr(t) - 0.5));
      return Math.max(bar(u), bar(v));
    },
  },
  cubes: {
    label: "Cubes", hint: "Stacked blocks", up: HEX, size: 6, fine: 0.5,
    height(u, v) {
      const side = 1 / Math.sqrt(3);
      const j = Math.round(v - 0.5);
      let best = Infinity, px = 0, py = 0;
      for (const row of [j - 1, j, j + 1]) {
        const x = fr(u + (row & 1) * 0.5) - 0.5, y = (v - 0.5 - row) * HEX;
        const d = x * x + y * y;
        if (d < best) { best = d; px = x / side; py = y / side; }
      }
      // Three edges leave the front corner: down, up-left and up-right.
      // Each drops one level, and every face spans two of them.
      const right = px / HEX, a = Math.abs(right);
      const drop = py > a / 2 ? 2 * py : a + Math.max(0, a / 2 - py);
      return clamp(1 - drop / 2);
    },
  },
  facets: {
    label: "Low-poly", hint: "Cut like a gem", up: 0.85, size: 5, fine: 0.7,
    height(u, v, { around }) {
      const j0 = Math.floor(v), i0 = Math.floor(u);
      for (let j = j0 - 1; j <= j0 + 1; j++) for (let i = i0 - 2; i <= i0 + 1; i++) {
        const odd = j & 1;
        const a = corner(i, j, around), b = corner(i + 1, j, around);
        const c = corner(i + odd, j + 1, around), d = corner(i + 1 + odd, j + 1, around);
        for (const [p, q, r] of [[a, c, b], [b, c, d]]) {
          const det = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]);
          const s = ((u - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (v - p[1])) / det;
          const t = ((q[0] - p[0]) * (v - p[1]) - (u - p[0]) * (q[1] - p[1])) / det;
          if (s >= -1e-9 && t >= -1e-9 && s + t <= 1 + 1e-9) return clamp(p[2] + s * (q[2] - p[2]) + t * (r[2] - p[2]));
        }
      }
      return 0;
    },
  },
  hearts: {
    label: "Hearts", hint: "Puffy love", up: 0.85, size: 7, fine: 0.35,
    height(u, v) {
      const [x, y] = staggered(u, v, 0.85);
      return puff(insideHeart(x / 0.66, y / 0.66 + 0.54), 0.3);
    },
  },
  stars: {
    label: "Stars", hint: "Five sharp points", up: 0.88, size: 7, fine: 0.3,
    height(u, v) {
      const [x, y] = staggered(u, v, 0.88);
      // Fold onto one half-point: its edge runs from the tip to the notch.
      const turn = Math.PI / 5, a = Math.atan2(x, y);
      const f = Math.abs(a - 2 * turn * Math.round(a / (2 * turn))), r = Math.hypot(x, y);
      const tip = 0.52, notch = 0.235;
      const nx = notch * Math.sin(turn), ny = notch * Math.cos(turn) - tip;
      const side = (nx * tip + r * Math.sin(f) * ny - r * Math.cos(f) * nx) / Math.hypot(nx, ny);
      // Blunt the tips to a width a nozzle can draw. The ridges run to the middle.
      const edge = Math.min(side, 0.45 - r);
      return puff(edge, 0.08) * (0.45 + 0.55 * (1 - r / 0.45));
    },
  },
  daisies: {
    label: "Daisies", hint: "Petals and buttons", up: 0.88, size: 8, fine: 0.35,
    height(u, v) {
      const [x, y] = staggered(u, v, 0.88);
      const r = Math.hypot(x, y), step = Math.PI / 3, a = Math.atan2(x, y);
      const f = a - step * Math.round(a / step);
      const petal = 1 - Math.hypot((r * Math.cos(f) - 0.285) / 0.165, r * Math.sin(f) / 0.115);
      const button = 1 - r / 0.125;
      return Math.max(0.8 * puff(petal, 0.7), puff(button, 0.8));
    },
  },
  drip: {
    label: "Icing", hint: "Melting over the rim", up: 0.9, size: 6, fine: 0.4,
    height(u, v, { around, rows }) {
      const tall = rows * 0.9, y = (rows - v) * 0.9;
      const i = Math.floor(u);
      let d = y - tall * 0.2;
      for (let k = i - 1; k <= i + 1; k++) {
        const x = u - k - 0.5, end = tall * (0.32 + 0.4 * noise(k, 3, around));
        const drop = Math.min(
          Math.hypot(x, y - Math.max(0, Math.min(end, y))) - 0.25,
          Math.hypot(x, y - end) - 0.3,
        );
        // Blend neighbours into the rounded webs between runs of icing.
        const h = clamp(0.5 + (d - drop) / 0.44);
        d = d + (drop - d) * h - 0.22 * h * (1 - h);
      }
      return puff(-d, 0.22);
    },
  },
};

export const isWallPattern = (id: string): id is WallPattern => Object.hasOwn(WALL_PATTERNS, id);

/** Steepest underside, in mm outward per mm up. 1 is the usual 45 degree limit. */
export const MAX_OVERHANG = 1;

/** Deepest a pattern goes, as a share of its repeat, so small shapes stay stubby instead of turning into spikes. */
export const MAX_ASPECT = 0.35;

/**
 * How far each point of a closed ring can move outward before the wall runs
 * into itself: the largest circle that touches the point and stays clear of
 * the rest. Open sides have no limit; the bottom of a sharp crease has none to give.
 */
export function outwardRoom(ring: [number, number][], normals: [number, number][], limit: number): Float32Array {
  const n = ring.length, room = new Float32Array(n).fill(limit);
  const skip = Math.max(1, Math.floor(n / 1500));
  for (let i = 0; i < n; i++) {
    const [x, y] = ring[i], [nx, ny] = normals[i];
    let r = limit;
    for (let j = 0; j < n; j += skip) {
      const dx = ring[j][0] - x, dy = ring[j][1] - y, out = dx * nx + dy * ny;
      if (out <= 1e-6) continue;
      const reach = (dx * dx + dy * dy) / (2 * out);
      if (reach < r) r = reach;
    }
    room[i] = r;
  }
  return room;
}

/** Let a pattern swell up gently on both sides of a crease. An abrupt stop would leave a thin slit there. */
export function easeAlong(room: Float32Array, ring: [number, number][], slope = 0.35) {
  const n = ring.length;
  const step = (a: number, b: number) => {
    const reach = room[a] + slope * Math.hypot(ring[a][0] - ring[b][0], ring[a][1] - ring[b][1]);
    if (reach < room[b]) room[b] = reach;
  };
  // Two laps each way carry a crease past the start of the ring.
  for (let k = 0; k < 2 * n; k++) step(k % n, (k + 1) % n);
  for (let k = 2 * n; k > 0; k--) step(k % n, (k - 1) % n);
  return room;
}
