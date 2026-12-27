import { breaker, doodles, fillers, monstera, type Motif, paw, spiralMotif } from "./wallMotifs";

/**
 * Wall patterns drawn from small height functions. buildShell keeps them
 * printable: it props up steep undersides and flattens them in tight creases.
 */
export type WallPattern =
  | "honeycomb" | "weave" | "scales" | "knit" | "waffle" | "cubes"
  | "facets" | "hearts" | "stars" | "daisies" | "drip" | "piping" | "blossoms" | "monstera" | "vine" | "bamboo"
  | "ocean" | "surf" | "spirals" | "doodles" | "cheese" | "dragon" | "paws";

/** The wall as the pattern sees it, in whole repeats. A lining covers only the edge it is named after. */
interface Wall { around: number; rows: number; lining?: "top" | "bottom" }

interface Pattern {
  label: string;
  hint: string;
  /** height of one row, as a share of the repeat around the wall */
  up: number;
  /** smallest repeat (mm) at which the shape still reads */
  size: number;
  /** finest detail, as a share of the repeat. Decides how fine the mesh is. */
  fine: number;
  /** Rolls over the rim like something poured, instead of fading out below it. */
  rim?: boolean;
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

/** The staggered cell a point is in: its column and row, and the offset from its centre. */
function cell(u: number, v: number, up: number) {
  const j = Math.floor(v), i = Math.floor(u + (j & 1) * 0.5);
  const [x, y] = staggered(u, v, up);
  return { i, j, x, y };
}

/** A drawing turned by an angle. */
function turned(motif: Motif, x: number, y: number, angle: number) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return motif(x * c + y * s, y * c - x * s);
}

/** Blend two distances into one flowing shape. Negative is inside. */
function melt(a: number, b: number, k: number) {
  const h = clamp(0.5 + (a - b) / (2 * k));
  return a + (b - a) * h - k * h * (1 - h);
}

/** Distance inside a pointed leaf lying along x, `long` and `wide` from its centre. */
function insideLeaf(x: number, y: number, long: number, wide: number) {
  const r = (long * long + wide * wide) / (2 * wide);
  return r - Math.hypot(x, Math.abs(y) + r - wide);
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
    height(u, v, { rows, lining }) {
      // Tips point up, so every ledge faces the ceiling and prints cleanly.
      for (let row = Math.floor(v) - 1; ; row++) {
        // The last row of a bottom lining keeps its tips.
        if (lining === "bottom" && row >= rows) return 0;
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
    label: "Icing", hint: "Melting over the rim", up: 1.15, size: 8, fine: 0.35, rim: true,
    height(u, v, { around, rows, lining }) {
      // Along the bottom it lies the other way up, as a melted puddle.
      const tall = rows * 1.15, y = (lining === "bottom" ? v : rows - v) * 1.15;
      const i = Math.floor(u);
      let d = y - Math.min(0.38, tall * 0.24), low = 0;
      for (let k = i - 1; k <= i + 1; k++) {
        // Long and short runs take turns, each with its own width and place.
        const wide = 0.2 + 0.12 * noise(k, 5, around), x = u - k - 0.5 - (noise(k, 9, around) - 0.5) * 0.24;
        const long = ((k % around) + around) % around & 1 ? 0.36 + 0.16 * noise(k, 3, around) : 0.6 + 0.3 * noise(k, 3, around);
        const end = Math.max(0.05, tall * long - wide);
        // A run thins on its way down and gathers into a heavy drop.
        const drop = Math.hypot(x, y - clamp(y / end) * end) - wide * (1 - 0.2 * Math.sin(Math.PI * clamp(y / end)));
        low = Math.max(low, smooth(wide * 2.2, 0, Math.hypot(x, y - end)));
        d = melt(d, drop, 0.16);
      }
      return puff(-d, 0.22) * (0.76 + 0.24 * low);
    },
  },
  piping: {
    label: "Piped cream", hint: "Shells from a piping bag", up: 0.9, size: 6, fine: 0.3,
    height(u, v) {
      const y = (fr(v) - 0.5) * 0.9;
      let best = 0;
      // Each shell swells at its head and tucks its tail under the next one.
      for (const x of [fr(u), fr(u) + 1]) {
        const t = x / 1.3;
        if (t >= 1) continue;
        const wide = 0.43 * (t < 0.36 ? Math.sqrt(1 - (1 - t / 0.36) ** 2) : 1 - 0.8 * smooth(0.36, 1, t));
        const across = y / Math.max(wide, 0.001);
        if (Math.abs(across) >= 1) continue;
        // The star nozzle leaves deep grooves that fan out from the tail.
        const groove = Math.sqrt(Math.abs(Math.cos(4.5 * Math.asin(across))));
        best = Math.max(best, Math.sqrt(1 - across * across) * Math.sqrt(wide / 0.43) * (0.5 + 0.5 * groove));
      }
      return best;
    },
  },
  blossoms: {
    label: "Blossoms", hint: "Scattered flowers", up: 0.92, size: 8, fine: 0.35,
    height(u, v, { around }) {
      const { i, j, x, y } = cell(u, v, 0.92);
      const px = x - (noise(i, j, around) - 0.5) * 0.12, py = y - (noise(i, j + 50, around) - 0.5) * 0.06;
      const r = Math.hypot(px, py), step = (2 * Math.PI) / 5, a = Math.atan2(px, py) + noise(i, j + 90, around) * step;
      const f = a - step * Math.round(a / step), along = r * Math.cos(f), side = r * Math.sin(f);
      // Petals are widest near their tips.
      const petal = 1 - Math.hypot((along - 0.28) / 0.17, side / (0.085 + 0.28 * Math.max(0, along) - 0.12 * along * along));
      return Math.max(0.72 * puff(petal, 0.45) * smooth(0.11, 0.16, r), puff(1 - r / 0.115, 0.8));
    },
  },
  monstera: {
    label: "Leaves", hint: "Tropical monstera", up: 0.9, size: 10, fine: 0.3,
    height(u, v, { around }) {
      const { i, j, x, y } = cell(u, v, 0.9);
      const lean = (noise(i, j, around) - 0.5) * 1.1 + (j & 1 ? Math.PI : 0);
      // A shallow groove marks the rib.
      const rib = Math.abs(x * Math.cos(lean) + y * Math.sin(lean));
      return puff(turned(monstera, x, y, lean), 0.06) * (1 - 0.4 * smooth(0.04, 0, rib));
    },
  },
  vine: {
    label: "Vine", hint: "Leaves on a stem", up: 0.72, size: 8, fine: 0.3,
    height(u, v) {
      const j = Math.floor(v), t = fr(u + (j & 1) * 0.25), y = (v - j - 0.5) * 0.72;
      const bend = 2 * Math.PI, stem = 0.055 * Math.sin(bend * t);
      let h = 0.6 * puff(0.045 - Math.abs(y - stem) / Math.hypot(1, 0.055 * bend * Math.cos(bend * t)), 0.04);
      // A leaf above each rise and one below each dip, both reaching along the stem.
      for (const [at, side] of [[0.02, 1], [0.52, -1]]) for (const lap of [-1, 0, 1]) {
        const dx = t - at - lap, dy = (y - stem) * side, c = Math.cos(0.62), s = Math.sin(0.62);
        const x = dx * c + dy * s - 0.25, across = dy * c - dx * s;
        const edge = insideLeaf(x, across, 0.235, 0.135);
        // A crease down the middle of the leaf.
        h = Math.max(h, puff(edge, 0.05) * (0.72 + 0.28 * smooth(0, 0.05, Math.abs(across))));
      }
      return h;
    },
  },
  bamboo: {
    label: "Bamboo", hint: "Stalks side by side", up: 1.7, size: 4.5, fine: 0.5,
    height(u, v, { around }) {
      const i = Math.floor(u), x = Math.abs(fr(u) - 0.5);
      const t = fr(v + noise(i, 2, around)), joint = Math.min(t, 1 - t) * 1.7;
      // Every piece flares towards its joints, and stalks come in two widths.
      const wide = (0.32 + 0.08 * noise(i, 6, around)) * (1 + 0.16 * smooth(0.5, 0.04, joint));
      return Math.sqrt(clamp(1 - (x / wide) ** 2)) * smooth(0.02, 0.09, joint) * (0.8 + 0.2 * smooth(0.3, 0.08, joint));
    },
  },
  ocean: {
    label: "Sea waves", hint: "Japanese wave fans", up: 0.5, size: 10, fine: 0.3,
    height(u, v, { rows, lining }) {
      // Two rows of fans to a repeat. The lower ones lie in front.
      const y = v * 0.5;
      for (let k = Math.floor(v * 2) - 1; k <= v * 2 + 1; k++) {
        if (lining === "bottom" && k > rows * 2 - 2) return 0;
        const r = Math.hypot(fr(u + (k & 1) * 0.5) - 0.5, y - k * 0.25);
        if (r >= 0.5) continue;
        const band = Math.min(...[0.44, 0.275, 0.11].map((c) => Math.abs(r - c)));
        return 0.12 + 0.88 * puff(0.056 - band, 0.045);
      }
      return 0;
    },
  },
  surf: {
    label: "Surf", hint: "Curling breakers", up: 0.66, size: 8, fine: 0.3,
    height(u, v) {
      const j = Math.floor(v);
      return puff(breaker(fr(u + (j & 1) * 0.5) - 0.5, (v - j - 0.5) * 0.66), 0.055);
    },
  },
  spirals: {
    label: "Spirals", hint: "Rolled-up swirls", up: 0.88, size: 8, fine: 0.3,
    height(u, v) {
      const [x, y] = staggered(u, v, 0.88);
      return puff(spiralMotif(x, y), 0.05);
    },
  },
  doodles: {
    label: "Doodles", hint: "Suns, stars and clouds", up: 0.94, size: 10, fine: 0.22,
    height(u, v, { around, rows }) {
      const { i, j, x, y } = cell(u, v, 0.94), n = doodles.length;
      // Take the drawings in turn. The last column must not match the first.
      const column = ((i % around) + around) % around;
      const turn = column === around - 1 && column % n === 0 ? 2 : column;
      const kind = (((turn + j * 2) % n) + n) % n;
      let d = turned(doodles[kind], x, y, (noise(i, j, around) - 0.5) * 0.5);
      // Marks sit in the gaps between two rows, halfway from one drawing to the next.
      const row = Math.round(v), gap = Math.round(2 * u - 0.5);
      if (row > 0 && row < rows) d = Math.max(d, fillers[(gap + row) & 1](u - gap / 2 - 0.25, (v - row) * 0.94));
      return puff(d, 0.035);
    },
  },
  cheese: {
    label: "Cheese", hint: "Full of holes", up: 0.9, size: 6, fine: 0.5,
    height(u, v, { around }) {
      let h = 1;
      const j0 = Math.floor(v);
      for (let j = j0 - 1; j <= j0 + 1; j++) {
        const shift = (j & 1) * 0.5, i0 = Math.floor(u + shift);
        for (let i = i0 - 1; i <= i0 + 1; i++) {
          const size = noise(i, j, around);
          const x = u + shift - i - 0.5 - (noise(i, j + 40, around) - 0.5) * 0.3;
          const y = (v - j - 0.5 - (noise(i, j + 80, around) - 0.5) * 0.3) * 0.9;
          const r = Math.hypot(x, y) / (0.13 + 0.25 * size);
          // A round scoop with a crisp lip.
          if (r < 1) h = Math.min(h, 1 - Math.pow(1 - r ** 4, 0.6));
        }
      }
      return h;
    },
  },
  dragon: {
    label: "Dragon scales", hint: "Pointed armour", up: 0.84, size: 8, fine: 0.35,
    height(u, v, { rows, lining }) {
      // Tips point up like the round scales, so the ledges print cleanly.
      // Plates are a full row tall and start every half row.
      let front = -1, blend = 0;
      for (let row = Math.floor(v * 2) - 2; row <= v * 2 + 2; row++) {
        if (lining === "bottom" && row > rows * 2 - 2) break;
        const x = Math.abs(fr(u + (row & 1) * 0.5) - 0.5), y = v * 0.84 - row * 0.42;
        const edge = 0.84 * (1 - Math.pow(2 * x, 1.6)) - y;
        if (edge <= 0) continue;
        // Each plate lifts towards its tip and carries a ridge down the middle.
        const h = clamp(0.06 + 0.72 * clamp(y / 0.84) + 0.26 * smooth(0.09, 0, x) * smooth(0, 0.3, y));
        if (front >= 0) return front * blend + h * (1 - blend);
        front = h;
        // A narrow slope down to the plate behind keeps the edge crisp but even.
        blend = smooth(0, 0.06, edge);
        if (blend === 1) return h;
      }
      return Math.max(0, front) * blend;
    },
  },
  paws: {
    label: "Paws", hint: "Tiny cat prints", up: 0.88, size: 8, fine: 0.35,
    height(u, v, { around }) {
      const { i, j, x, y } = cell(u, v, 0.88);
      return puff(turned(paw, x, y, (noise(i, j, around) - 0.5) * 0.6), 0.08);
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
