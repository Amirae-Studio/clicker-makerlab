/**
 * Small drawings for the wall patterns. Each one fits a square from -0.5 to
 * 0.5 with y pointing up, and returns how far inside the raised part a point is.
 */
type XY = [number, number];
export type Motif = (x: number, y: number) => number;

/** Distance to a line drawn through the points. */
function toLine(x: number, y: number, line: XY[]) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], [bx, by] = line[i];
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
    const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}

/** A smooth curve through the points. */
function curve(points: XY[], closed = false): XY[] {
  const n = points.length, out: XY[] = [], at = (i: number) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [p, q, r, s] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < 8; k++) {
      const t = k / 8;
      out.push([0, 1].map((a) => 0.5 * (2 * q[a] + (r[a] - p[a]) * t + (2 * p[a] - 5 * q[a] + 4 * r[a] - s[a]) * t * t + (3 * q[a] - p[a] - 3 * r[a] + s[a]) * t ** 3)) as XY);
    }
  }
  out.push(at(closed ? 0 : n - 1));
  return out;
}

const polar = (r: number, a: number, cx = 0, cy = 0): XY => [cx + r * Math.sin(a), cy + r * Math.cos(a)];
/** A curve given by its radius at each angle, clockwise from the top. */
const around = (r: (a: number) => number, from = 0, to = 2 * Math.PI, cx = 0, cy = 0, n = 48): XY[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = from + ((to - from) * i) / n; return polar(r(a), a, cx, cy); });
const ring = (r: number, cx = 0, cy = 0) => around(() => r, 0, 2 * Math.PI, cx, cy, 20);
const spiral = (from: number, to: number, turns: number, start: number) =>
  around((a) => from + ((to - from) * (a - start)) / (turns * 2 * Math.PI), start, start + turns * 2 * Math.PI, 0, 0, Math.ceil(turns * 28));

/** Lines of one pen width. */
const pen = (lines: XY[][], width: number): Motif => (x, y) => width / 2 - Math.min(...lines.map((l) => toLine(x, y, l)));

function inside(x: number, y: number, shape: XY[]) {
  let c = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [ax, ay] = shape[i], [bx, by] = shape[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) c = !c;
  }
  return c;
}

/** Looks a drawing up from a grid, as the wall asks for it about a million times. */
function sampled(motif: Motif): Motif {
  const N = 160;
  let grid: Float32Array | null = null;
  return (x, y) => {
    if (!grid) {
      grid = new Float32Array((N + 1) ** 2);
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) grid[j * (N + 1) + i] = motif(i / N - 0.5, j / N - 0.5);
    }
    if (Math.abs(x) > 0.5 || Math.abs(y) > 0.5) return -1;
    const gx = (x + 0.5) * N, gy = (y + 0.5) * N, i = Math.min(N - 1, Math.floor(gx)), j = Math.min(N - 1, Math.floor(gy));
    const a = gx - i, b = gy - j, k = j * (N + 1) + i;
    return (grid[k] * (1 - a) + grid[k + 1] * a) * (1 - b) + (grid[k + N + 1] * (1 - a) + grid[k + N + 2] * a) * b;
  };
}

/** A Swiss cheese plant leaf: a heart with wedges cut in from the edge. */
export const monstera = sampled((() => {
  const half: XY[] = [[0, 0.49], [0.12, 0.37], [0.31, 0.22], [0.43, 0.01], [0.41, -0.21], [0.27, -0.36], [0.1, -0.36], [0, -0.25]];
  const edge = [...curve(half), ...curve(half).reverse().map(([x, y]): XY => [-x, y])];
  // Each cut runs from near the rib out past the edge, and widens on the way.
  const cuts: [XY, XY][] = [[[0.17, 0.12], [0.46, 0.27]], [[0.18, -0.08], [0.52, -0.05]]];
  return (x: number, y: number) => {
    const side = Math.abs(x);
    let d = toLine(x, y, edge) * (inside(x, y, edge) ? 1 : -1);
    for (const [[ax, ay], [bx, by]] of cuts) {
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((side - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
      d = Math.min(d, Math.hypot(side - ax - t * dx, y - ay - t * dy) - (0.022 + 0.05 * t));
    }
    return d;
  };
})());

/** A rolled-up spiral with round ends. */
export const spiralMotif = sampled(pen([spiral(0.035, 0.39, 1.9, 0.6)], 0.115));

/** Line drawings: flower, star, sun, cloud, leaf and rainbow moon. */
const LINE = 0.082;
const drawings: XY[][][] = [
  [around((a) => 0.27 + 0.1 * Math.cos(5 * a)), ring(0.075)],
  [Array.from({ length: 11 }, (_, i) => polar(i % 2 ? 0.17 : 0.4, (i * Math.PI) / 5))],
  [spiral(0.03, 0.2, 1.75, 0), ...Array.from({ length: 9 }, (_, i): XY[] => [polar(0.31, (i * 2 * Math.PI) / 9), polar(0.41, (i * 2 * Math.PI) / 9)])],
  [curve([[-0.24, -0.2], [-0.38, -0.08], [-0.27, 0.06], [-0.17, 0.05], [-0.13, 0.22], [0.06, 0.25], [0.14, 0.1], [0.31, 0.1], [0.38, -0.06], [0.26, -0.2], [0, -0.21]], true)],
  [curve([[0, 0.41], [0.18, 0.2], [0.24, -0.02], [0.13, -0.2], [0, -0.25], [-0.13, -0.2], [-0.24, -0.02], [-0.18, 0.2], [0, 0.41]]),
    [[0, 0.16], [0, -0.42]], [[0, -0.1], [0.11, 0.02]], [[0, -0.1], [-0.11, 0.02]]],
  [0.12, 0.26, 0.4].map((r) => around(() => r, -Math.PI / 2, Math.PI / 2, 0, -0.18, 24)),
];
export const doodles = drawings.map((lines) => sampled(pen(lines, LINE)));

/** The little marks between doodles: a cross and a ring. */
const marks: XY[][][] = [[[[-0.06, -0.06], [0.06, 0.06]], [[-0.06, 0.06], [0.06, -0.06]]], [ring(0.06)]];
export const fillers = marks.map((lines) => sampled(pen(lines, LINE * 0.95)));

/** One curling wave. It runs off both sides, so ask it for the neighbours as well. */
export const breaker = (() => {
  const crest = curve([[-0.72, -0.24], [-0.5, -0.2], [-0.3, -0.05], [-0.14, 0.13], [0.04, 0.22], [0.2, 0.17], [0.27, 0.03], [0.2, -0.08], [0.08, -0.07], [0.06, 0.03]]);
  const line: Motif = (x, y) => 0.06 - toLine(x, y, crest);
  return sampled((x, y) => Math.max(line(x - 1, y), line(x, y), line(x + 1, y)));
})();

/** A cat's paw: one soft pad under four toes. */
export const paw = sampled((x, y) => {
  const side = Math.abs(x);
  const oval = (cx: number, cy: number, rx: number, ry: number, turn: number) => {
    const c = Math.cos(turn), s = Math.sin(turn), px = side - cx, py = y - cy;
    return (1 - Math.hypot((px * c + py * s) / rx, (py * c - px * s) / ry)) * Math.min(rx, ry);
  };
  // Three soft lobes blend into the pad.
  const lobes = [Math.hypot(side - 0.12, y + 0.2) - 0.12, Math.hypot(x, y + 0.08) - 0.14];
  const h = Math.max(0, Math.min(1, 0.5 + (lobes[0] - lobes[1]) / 0.2));
  const pad = lobes[0] + (lobes[1] - lobes[0]) * h - 0.1 * h * (1 - h);
  return Math.max(-pad, oval(0.115, 0.28, 0.095, 0.125, 0), oval(0.325, 0.1, 0.085, 0.115, 0.3));
});
