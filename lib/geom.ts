import ClipperLib from "clipper-lib";
import * as THREE from "three";

/**
 * 2D polygon maths on top of Clipper. Everything is in millimetres, y up.
 * Paths are Clipper integer paths scaled by SC.
 */
export type Pt = { X: number; Y: number };
export type Paths = Pt[][];
export const SC = 1000;
const C = ClipperLib;

function run(type: number, a: Paths, b: Paths = [], fill = C.PolyFillType.pftNonZero): Paths {
  if (!a.length && !b.length) return [];
  const c = new C.Clipper();
  if (a.length) c.AddPaths(a, C.PolyType.ptSubject, true);
  if (b.length) c.AddPaths(b, C.PolyType.ptClip, true);
  const out: Paths = [];
  c.Execute(type, out, fill, fill);
  return C.Clipper.CleanPolygons(out, 0.002 * SC);
}
export const union = (a: Paths, b: Paths = []) => run(C.ClipType.ctUnion, a, b);
export const subtract = (a: Paths, b: Paths) => (b.length ? run(C.ClipType.ctDifference, a, b) : a);
export const intersect = (a: Paths, b: Paths) => run(C.ClipType.ctIntersection, a, b);
export const evenOdd = (a: Paths) => run(C.ClipType.ctUnion, a, [], C.PolyFillType.pftEvenOdd);

/**
 * Flatten SVG path data into closed polylines. A small parser of our own (no DOM),
 * so the same code runs on the page and inside the build worker.
 * Handles M L H V C S Q T Z (absolute and relative); arcs become straight lines.
 */
export function parsePathD(d: string, div = 10): [number, number][][] {
  const tok = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? [];
  const out: [number, number][][] = [];
  let cur: [number, number][] = [];
  let i = 0, cmd = "", x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0, qx = 0, qy = 0, prev = "";
  const num = () => parseFloat(tok[i++]);
  const isNum = () => i < tok.length && !/^[a-zA-Z]$/.test(tok[i]);
  const flush = () => { if (cur.length >= 3) out.push(cur); cur = []; };
  const cubic = (x1: number, y1: number, x2: number, y2: number, ex: number, ey: number) => {
    for (let k = 1; k <= div; k++) {
      const t = k / div, u = 1 - t;
      cur.push([u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * ex, u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * ey]);
    }
  };
  const quad = (x1: number, y1: number, ex: number, ey: number) => {
    for (let k = 1; k <= div; k++) {
      const t = k / div, u = 1 - t;
      cur.push([u * u * x + 2 * u * t * x1 + t * t * ex, u * u * y + 2 * u * t * y1 + t * t * ey]);
    }
  };
  while (i < tok.length) {
    if (!isNum()) cmd = tok[i++];
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    const ox = rel ? x : 0, oy = rel ? y : 0;
    switch (C) {
      case "M": { flush(); x = num() + ox; y = num() + oy; sx = x; sy = y; cur.push([x, y]); cmd = rel ? "l" : "L"; break; }
      case "L": { x = num() + ox; y = num() + oy; cur.push([x, y]); break; }
      case "H": { x = num() + ox; cur.push([x, y]); break; }
      case "V": { y = num() + oy; cur.push([x, y]); break; }
      case "C": { const x1 = num() + ox, y1 = num() + oy, x2 = num() + ox, y2 = num() + oy, ex = num() + ox, ey = num() + oy; cubic(x1, y1, x2, y2, ex, ey); cx = x2; cy = y2; x = ex; y = ey; break; }
      case "S": {
        const x1 = /[CS]/i.test(prev) ? 2 * x - cx : x, y1 = /[CS]/i.test(prev) ? 2 * y - cy : y;
        const x2 = num() + ox, y2 = num() + oy, ex = num() + ox, ey = num() + oy; cubic(x1, y1, x2, y2, ex, ey); cx = x2; cy = y2; x = ex; y = ey; break;
      }
      case "Q": { const x1 = num() + ox, y1 = num() + oy, ex = num() + ox, ey = num() + oy; quad(x1, y1, ex, ey); qx = x1; qy = y1; x = ex; y = ey; break; }
      case "T": {
        const x1 = /[QT]/i.test(prev) ? 2 * x - qx : x, y1 = /[QT]/i.test(prev) ? 2 * y - qy : y;
        const ex = num() + ox, ey = num() + oy; quad(x1, y1, ex, ey); qx = x1; qy = y1; x = ex; y = ey; break;
      }
      case "A": { num(); num(); num(); num(); num(); x = num() + ox; y = num() + oy; cur.push([x, y]); break; }
      case "Z": { x = sx; y = sy; flush(); break; }
      default: i++;
    }
    prev = C;
  }
  flush();
  return out;
}

/** SVG path data -> polygons through a transform (even-odd, so holes stay holes). */
export function fromSvgPath(d: string, tf: (x: number, y: number) => [number, number], div = 10): Paths {
  if (!d || !d.trim()) return [];
  try {
    const raw: Paths = parsePathD(d, div).map((pts) => pts.map(([px, py]) => {
      const [X, Y] = tf(px, py);
      return { X: Math.round(X * SC), Y: Math.round(Y * SC) };
    }));
    return raw.length ? evenOdd(raw) : [];
  } catch {
    return [];
  }
}

/** Grow (d > 0) or shrink (d < 0) with round joins. */
export function offset(a: Paths, d: number): Paths {
  if (!a.length || Math.abs(d) < 1e-4) return a;
  const co = new C.ClipperOffset(2, 0.01 * SC);
  co.AddPaths(a, C.JoinType.jtRound, C.EndType.etClosedPolygon);
  const out: Paths = [];
  co.Execute(out, d * SC);
  return C.Clipper.CleanPolygons(out, 0.002 * SC);
}

/** Morphological open + close: removes slivers and cracks thinner than d. */
export const tidy = (a: Paths, d: number) => (d <= 0 || !a.length ? a : offset(offset(offset(offset(a, -d / 2), d), -d), d / 2));

export const area = (a: Paths) => a.reduce((s, p) => s + C.Clipper.Area(p), 0) / (SC * SC);
export const isOuter = (p: Pt[]) => C.Clipper.Orientation(p);

export function transform(a: Paths, f: (x: number, y: number) => [number, number]): Paths {
  return a.map((p) => p.map((q) => {
    const [x, y] = f(q.X / SC, q.Y / SC);
    return { X: Math.round(x * SC), Y: Math.round(y * SC) };
  }));
}
export const translate = (a: Paths, dx: number, dy: number) => transform(a, (x, y) => [x + dx, y + dy]);
export const scale = (a: Paths, s: number, sy = s) => transform(a, (x, y) => [x * s, y * sy]);
export const rotate = (a: Paths, deg: number) => {
  const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return transform(a, (x, y) => [x * c - y * s, x * s + y * c]);
};
export const mirrorX = (a: Paths) => transform(a, (x, y) => [-x, y]).map((p) => p.slice().reverse());

export interface Box { x0: number; y0: number; x1: number; y1: number; cx: number; cy: number; w: number; h: number }
export function bounds(a: Paths): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of a) for (const q of p) {
    if (q.X < x0) x0 = q.X; if (q.X > x1) x1 = q.X;
    if (q.Y < y0) y0 = q.Y; if (q.Y > y1) y1 = q.Y;
  }
  if (!isFinite(x0)) return null;
  x0 /= SC; x1 /= SC; y0 /= SC; y1 /= SC;
  return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}

const pointPaths = (polys: [number, number][][]): Paths =>
  polys.filter((p) => p.length >= 3).map((p) => p.map(([x, y]) => ({ X: Math.round(x * SC), Y: Math.round(y * SC) })));
export const fromPoints = (polys: [number, number][][]): Paths => union(pointPaths(polys));

export const toPts = (p: Pt[]): [number, number][] => p.map((q) => [q.X / SC, q.Y / SC]);

export function circle(cx: number, cy: number, r: number, n = 64): Paths {
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; pts.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]); }
  return fromPoints([pts]);
}
export function roundRect(cx: number, cy: number, w: number, h: number, r: number): Paths {
  r = Math.min(r, w / 2, h / 2);
  const inner = fromPoints([[[cx - w / 2 + r, cy - h / 2 + r], [cx + w / 2 - r, cy - h / 2 + r], [cx + w / 2 - r, cy + h / 2 - r], [cx - w / 2 + r, cy + h / 2 - r]]]);
  return r > 0.01 ? offset(inner, r) : inner;
}

/** Round-ended bar from p to q. */
export function bar(p: [number, number], q: [number, number], w: number): Paths {
  const co = new C.ClipperOffset(2, 0.01 * SC), out: Paths = [];
  co.AddPath([{ X: Math.round(p[0] * SC), Y: Math.round(p[1] * SC) }, { X: Math.round(q[0] * SC), Y: Math.round(q[1] * SC) }], C.JoinType.jtRound, C.EndType.etOpenRound);
  co.Execute(out, (w / 2) * SC);
  return out;
}
/** Thick open polyline. */
export function stroke(pts: [number, number][], w: number): Paths {
  const co = new C.ClipperOffset(2, 0.01 * SC), out: Paths = [];
  co.AddPath(pts.map(([x, y]) => ({ X: Math.round(x * SC), Y: Math.round(y * SC) })), C.JoinType.jtRound, C.EndType.etOpenRound);
  co.Execute(out, (w / 2) * SC);
  return out;
}

/** Bridge separate islands onto the biggest one so the part is a single piece. */
export function connect(a: Paths, w: number): Paths {
  for (let guard = 0; guard < 30; guard++) {
    // offsets and unions can leave empty contours behind; they are not islands to join
    a = a.filter((p) => p.length >= 3);
    const outers = a.filter(isOuter).sort((p, q) => Math.abs(C.Clipper.Area(q)) - Math.abs(C.Clipper.Area(p)));
    if (outers.length <= 1) return a;
    const pick = <T,>(p: T[], n = 160) => { const st = Math.max(1, Math.ceil(p.length / n)); return p.filter((_, i) => i % st === 0); };
    const main = pick(outers[0], 400);
    let bd = Infinity, bp = main[0], bq = outers[1][0];
    for (const o of outers.slice(1)) for (const q of pick(o)) for (const p of main) {
      const d = (p.X - q.X) ** 2 + (p.Y - q.Y) ** 2;
      if (d < bd) { bd = d; bp = p; bq = q; }
    }
    a = union(a, bar([bp.X / SC, bp.Y / SC], [bq.X / SC, bq.Y / SC], w));
  }
  return a;
}

/** The biggest outer contour alone (holes and islands dropped). */
export function mainContour(a: Paths): Pt[] | null {
  let best: Pt[] | null = null, ba = 0;
  for (const p of a) if (isOuter(p)) { const ar = Math.abs(C.Clipper.Area(p)); if (ar > ba) { ba = ar; best = p; } }
  return best;
}
export const solid = (a: Paths): Paths => { const m = mainContour(a); return m ? [m] : []; };

/** Inner holes of the main contour (in mm points). */
export const holesOf = (a: Paths) => a.filter((p) => !isOuter(p));

export function inside(a: Paths, x: number, y: number): boolean {
  const pt = { X: Math.round(x * SC), Y: Math.round(y * SC) };
  let w = 0;
  for (const p of a) if (C.Clipper.PointInPolygon(pt, p) !== 0) w += isOuter(p) ? 1 : -1;
  return w > 0;
}

/** Distance from a point to the nearest boundary edge. */
export function edgeDist(a: Paths, x: number, y: number): number {
  let best = Infinity;
  const X = x * SC, Y = y * SC;
  for (const p of a) for (let i = 0; i < p.length; i++) {
    const u = p[i], v = p[(i + 1) % p.length];
    const dx = v.X - u.X, dy = v.Y - u.Y, l2 = dx * dx + dy * dy;
    let t = l2 ? ((X - u.X) * dx + (Y - u.Y) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    const ex = u.X + t * dx - X, ey = u.Y + t * dy - Y, d = ex * ex + ey * ey;
    if (d < best) best = d;
  }
  return Math.sqrt(best) / SC;
}

/** The point deepest inside the area (good place for the switch). */
export function deepestPoint(a: Paths): [number, number] {
  const b = bounds(a);
  if (!b) return [0, 0];
  let best: [number, number] = [b.cx, b.cy], bd = -1;
  const scan = (cx: number, cy: number, span: number, n: number) => {
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const x = cx - span / 2 + (span * i) / n, y = cy - span / 2 + (span * j) / n;
      if (!inside(a, x, y)) continue;
      const d = edgeDist(a, x, y);
      if (d > bd) { bd = d; best = [x, y]; }
    }
  };
  scan(b.cx, b.cy, Math.max(b.w, b.h), 22);
  scan(best[0], best[1], Math.max(b.w, b.h) / 8, 12);
  return best;
}

/** Evenly resample a closed ring at roughly `step` spacing (counter-clockwise result). */
export function resample(p: Pt[], step: number, maxN = 900): [number, number][] {
  let pts = toPts(p);
  if (!C.Clipper.Orientation(p)) pts = pts.reverse();
  let L = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; L += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  const n = Math.max(48, Math.min(maxN, Math.round(L / step)));
  const st = L / n, out: [number, number][] = [];
  let seg = 0, acc = 0, a = pts[0], b = pts[1 % pts.length], sl = Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (let k = 0; k < n; k++) {
    const target = k * st;
    while (acc + sl < target && seg < pts.length) {
      acc += sl; seg++;
      a = pts[seg % pts.length]; b = pts[(seg + 1) % pts.length]; sl = Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    const t = sl ? (target - acc) / sl : 0;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

/** Chaikin-ish relaxation: rounds off pixel stair steps on traced outlines. */
export function smoothPaths(a: Paths, step: number, iters: number): Paths {
  if (!a.length || iters <= 0) return a;
  const out = a.map((poly) => {
    if (poly.length < 6) return poly;
    let cur = resample(poly, step, 1600);
    if (!isOuter(poly)) cur = cur.reverse();
    for (let it = 0; it < iters; it++) {
      const prev = cur, n = prev.length;
      cur = prev.map((p, i) => {
        const u = prev[(i + n - 1) % n], v = prev[(i + 1) % n];
        return [p[0] * 0.5 + (u[0] + v[0]) * 0.25, p[1] * 0.5 + (u[1] + v[1]) * 0.25] as [number, number];
      });
    }
    return cur.map(([x, y]) => ({ X: Math.round(x * SC), Y: Math.round(y * SC) }));
  });
  return union(out);
}

/** Polygons -> THREE shapes (holes nested) via a PolyTree. */
export function toShapes(a: Paths): THREE.Shape[] {
  if (!a.length) return [];
  const c = new C.Clipper(), tree = new C.PolyTree();
  c.AddPaths(a, C.PolyType.ptSubject, true);
  c.Execute(C.ClipType.ctUnion, tree, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const pts = (n: any) => n.Contour().map((p: Pt) => new THREE.Vector2(p.X / SC, p.Y / SC));
  const shapes: THREE.Shape[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const walk = (n: any) => {
    const contour = pts(n);
    if (contour.length < 3) return;
    const sh = new THREE.Shape(contour);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    n.Childs().forEach((h: any) => {
      const hp = pts(h);
      if (hp.length >= 3) sh.holes.push(new THREE.Path(hp));
      h.Childs().forEach(walk);
    });
    shapes.push(sh);
  };
  tree.Childs().forEach(walk);
  return shapes;
}

/** Split polygons into separate pieces: each outer contour with its own holes. */
export function islands(a: Paths): Paths[] {
  if (!a.length) return [];
  const c = new C.Clipper(), tree = new C.PolyTree();
  c.AddPaths(a, C.PolyType.ptSubject, true);
  c.Execute(C.ClipType.ctUnion, tree, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  const out: Paths[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const walk = (n: any) => {
    const piece: Paths = [n.Contour()];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    n.Childs().forEach((h: any) => { piece.push(h.Contour()); h.Childs().forEach(walk); });
    out.push(piece);
  };
  tree.Childs().forEach(walk);
  return out;
}

/**
 * Earcut fills a planar polygon correctly, but its long diagonals can cut
 * across several bends when the two sides of a bevel have different heights.
 * Flip interior diagonals to locally Delaunay ones, leaving every boundary
 * (including holes and split tips) intact.
 */
function refineBevel(pts: Pt[], faces: number[][]) {
  const edge = (a: number, b: number) => a * pts.length + b;
  const adjacent = new Map<number, number[]>();
  const pending: number[] = [];
  const register = (face: number[]) => {
    for (let i = 0; i < 3; i++) {
      const a = face[i], b = face[(i + 1) % 3];
      adjacent.set(edge(a, b), face);
      if (adjacent.has(edge(b, a))) pending.push(edge(a, b));
    }
  };
  const turn = (a: Pt, b: Pt, c: Pt) => (b.X - a.X) * (c.Y - a.Y) - (b.Y - a.Y) * (c.X - a.X);
  const cot = (p: Pt, a: Pt, b: Pt) =>
    ((a.X - p.X) * (b.X - p.X) + (a.Y - p.Y) * (b.Y - p.Y)) / turn(p, a, b);

  faces.forEach(register);
  while (pending.length) {
    const key = pending.pop()!;
    const a = Math.floor(key / pts.length), b = key % pts.length;
    const left = adjacent.get(key), right = adjacent.get(edge(b, a));
    if (!left || !right) continue;
    const c = left[(left.indexOf(a) + 2) % 3], d = right[(right.indexOf(b) + 2) % 3];
    // Only flip convex quads where the opposite angles add up to more than pi.
    if (turn(pts[c], pts[d], pts[b]) <= 0 || turn(pts[d], pts[c], pts[a]) <= 0) continue;
    if (cot(pts[c], pts[a], pts[b]) + cot(pts[d], pts[b], pts[a]) >= -1e-10) continue;
    adjacent.delete(key);
    adjacent.delete(edge(b, a));
    left[0] = c; left[1] = d; left[2] = b;
    right[0] = d; right[1] = c; right[2] = a;
    register(left);
    register(right);
  }
}

type Normal = [number, number, number];
const up: Normal = [0, 0, 1], down: Normal = [0, 0, -1];
const pointKey = (p: Pt) => `${p.X},${p.Y}`;

/** The profile is a quarter circle. Use its tangent for shading, independently
 * of which diagonal the triangulator picks or how many points a ring has. */
function ringNormals(paths: Paths, angle: number) {
  const normals = new Map<string, Normal>();
  const radial = Math.cos(angle), vertical = Math.sin(angle);
  for (const ring of paths) {
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], prev = ring[(i + ring.length - 1) % ring.length], next = ring[(i + 1) % ring.length];
      const ax = p.X - prev.X, ay = p.Y - prev.Y, bx = next.X - p.X, by = next.Y - p.Y;
      const la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1;
      const tx = ax / la + bx / lb, ty = ay / la + by / lb;
      const k = radial / (Math.hypot(tx, ty) || 1);
      normals.set(pointKey(p), [ty * k, -tx * k, vertical]);
    }
  }
  return normals;
}

/** Offset the footprint inward so rounding never pushes a colour into its
 * neighbour. Thin tips can end or split as the profile approaches the top. */
export function extrudeArtwork(paths: Paths, depth: number, z: number, bevel: number, bottomHole?: Pt[]) {
  const radius = bevel < .05 ? 0 : Math.min(bevel, depth / 2);
  if (!radius && !bottomHole) return flatPrism(paths, depth, z);
  const positions: number[] = [], normals: number[] = [];
  const vertex = (p: Pt, h: number, normal: Normal) => {
    positions.push(p.X / SC, p.Y / SC, h);
    normals.push(...normal);
  };
  const surface = (polys: Paths, emit: (p: Pt) => void, side: "bottom" | "round" | "top") => {
    for (const piece of islands(polys)) {
      const [outer, ...holes] = piece.map(ring => ring.map(p => new THREE.Vector2(p.X, p.Y)));
      const pts = piece.flat();
      const faces = THREE.ShapeUtils.triangulateShape(outer, holes);
      if (side === "round") refineBevel(pts, faces);
      for (const [a, b, c] of faces) {
        emit(pts[side === "bottom" ? c : a]);
        emit(pts[b]);
        emit(pts[side === "bottom" ? a : c]);
      }
    }
  };

  const shoulder = z + depth - radius;
  let current = paths, height = shoulder, lower = ringNormals(paths, 0);
  surface(bottomHole ? [...paths, bottomHole.slice().reverse()] : paths, p => vertex(p, z, down), "bottom");
  for (const ring of paths) {
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      const np = lower.get(pointKey(p))!, nq = lower.get(pointKey(q))!;
      vertex(p, z, np); vertex(q, z, nq); vertex(q, shoulder, nq);
      vertex(p, z, np); vertex(q, shoulder, nq); vertex(p, shoulder, np);
    }
  }

  // Keep the first inset several integer units wide even on tiny bevels.
  const steps = radius ? Math.max(4, Math.min(16, Math.floor(Math.sqrt(radius * SC / 4)))) : 0;
  for (let i = 1; i <= steps && current.length; i++) {
    const angle = i * Math.PI / (2 * steps);
    // Split self-touching tips before they become edges of two adjacent bands.
    const inset = offset(paths, -radius * (1 - Math.cos(angle)));
    const inner = C.Clipper.SimplifyPolygons(inset, C.PolyFillType.pftNonZero) as Paths;
    const nextHeight = shoulder + radius * Math.sin(angle);
    const upper = ringNormals(inner, angle);
    // Reverse the inset for non-zero winding subtraction in islands(). This
    // avoids cleaning a shared edge twice and dropping a point on just one side.
    const band = [...current, ...inner.map(ring => ring.slice().reverse())];
    surface(band, p => {
      const key = pointKey(p), normal = upper.get(key);
      if (normal) vertex(p, nextHeight, normal);
      else vertex(p, height, lower.get(key) ?? up);
    }, "round");
    current = inner;
    height = nextHeight;
    lower = upper;
  }
  surface(current, p => vertex(p, height, up), "top");
  if (!positions.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return g;
}

/** A straight prism, optionally rounded along its top edge. */
export function extrude(a: Paths, depth: number, z = 0, bevel = 0): THREE.BufferGeometry | null {
  return bevel > 0 ? extrudeArtwork(a, depth, z, bevel) : flatPrism(a, depth, z);
}

function flatPrism(a: Paths, depth: number, z: number): THREE.BufferGeometry | null {
  if (!a.length || depth <= 0.01) return null;
  const shapes = toShapes(a);
  if (!shapes.length) return null;
  const g = new THREE.ExtrudeGeometry(shapes, { depth, bevelEnabled: false, curveSegments: 4 });
  g.deleteAttribute("uv");
  return g.translate(0, 0, z);
}

/**
 * Triangulate a flat face without losing any of its points. Earcut drops points
 * in a straight row, like the feet of letters on one baseline, and the walls
 * that still use them then leave cracks. A bend far below print resolution, used
 * only to choose the triangles, keeps every row from being quite straight.
 */
export function triangulateAll(contour: [number, number][], holes: [number, number][][]): number[][] {
  const bend = (ring: [number, number][]) => ring.map(([x, y]) => new THREE.Vector2(x + 1e-6 * y * y, y + 1e-6 * x * x));
  return THREE.ShapeUtils.triangulateShape(bend(contour), holes.map(bend));
}

/** A straight prism for lettering, watertight even where letters share a baseline. */
export function letterPrism(a: Paths, depth: number, z = 0): THREE.BufferGeometry | null {
  const pos: number[] = [];
  for (const piece of islands(a)) {
    const [outer, ...holes] = piece.map(toPts), all = [outer, ...holes].flat();
    for (const [i, j, k] of triangulateAll(outer, holes)) {
      const [p, q, r] = [all[i], all[j], all[k]];
      pos.push(...p, z + depth, ...q, z + depth, ...r, z + depth, ...r, z, ...q, z, ...p, z);
    }
    for (const ring of [outer, ...holes]) ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length];
      pos.push(...p, z, ...q, z, ...q, z + depth, ...p, z, ...q, z + depth, ...p, z + depth);
    });
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Keep each part's normals when the guide and stem are joined to the lid. */
export function mergeSimple(list: (THREE.BufferGeometry | null | undefined)[]): THREE.BufferGeometry {
  const parts = list.filter((g): g is THREE.BufferGeometry => !!g).map(g => g.index ? g.toNonIndexed() : g);
  const count = parts.reduce((n, g) => n + g.attributes.position.count, 0);
  const positions = new Float32Array(count * 3), normals = new Float32Array(count * 3);
  let offset = 0;
  for (const g of parts) {
    if (!g.attributes.normal) g.computeVertexNormals();
    positions.set(g.attributes.position.array, offset);
    normals.set(g.attributes.normal.array, offset);
    offset += g.attributes.position.count * 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  return g;
}

/** Polygons -> SVG path data (y flipped so +y is up on screen). */
export const toSvgD = (a: Paths) =>
  a.map((p) => "M" + p.map((q) => `${(q.X / SC).toFixed(2)} ${(-q.Y / SC).toFixed(2)}`).join("L") + "Z").join("");

/** Cross-section of a closed mesh at height z, as filled areas. */
export function sliceMesh(g: THREE.BufferGeometry, z: number, fill: "evenOdd" | "solid" = "evenOdd"): Paths {
  const pos = g.getAttribute("position");
  const idx = g.index;
  const n = idx ? idx.count : pos.count;
  const v = (i: number) => { const k = idx ? idx.getX(i) : i; return [pos.getX(k), pos.getY(k), pos.getZ(k)]; };
  const key = (x: number, y: number) => `${Math.round(x * 1e4)},${Math.round(y * 1e4)}`;
  const pt = new Map<string, [number, number]>();
  const adj = new Map<string, string[]>();
  const link = (a: string, b: string) => { if (!adj.has(a)) adj.set(a, []); adj.get(a)!.push(b); };
  for (let t = 0; t < n; t += 3) {
    const p = [v(t), v(t + 1), v(t + 2)];
    const hit: [number, number][] = [];
    for (let e = 0; e < 3; e++) {
      const a = p[e], b = p[(e + 1) % 3];
      if ((a[2] - z) * (b[2] - z) < 0) { const u = (z - a[2]) / (b[2] - a[2]); hit.push([a[0] + u * (b[0] - a[0]), a[1] + u * (b[1] - a[1])]); }
    }
    if (hit.length !== 2) continue;
    const ka = key(hit[0][0], hit[0][1]), kb = key(hit[1][0], hit[1][1]);
    if (ka === kb) continue;
    pt.set(ka, hit[0]); pt.set(kb, hit[1]); link(ka, kb); link(kb, ka);
  }
  // walk each loop; edges are undirected because triangle edge order says nothing about direction
  const polys: [number, number][][] = [];
  const seen = new Set<string>();
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const poly: [number, number][] = [];
    let prev = "", k = start;
    while (k && !seen.has(k)) {
      seen.add(k); poly.push(pt.get(k)!);
      const nb = adj.get(k)!.find((x) => x !== prev && !seen.has(x)) ?? "";
      prev = k; k = nb;
    }
    if (poly.length > 2) polys.push(poly);
  }
  // The walk above has arbitrary winding. A non-zero union before the
  // parity fill would erase nested holes such as the top3 cross.
  const rings = pointPaths(polys);
  // A sculpted crown can combine several overlapping solid domes.
  if (fill === "solid") return union(rings.map(ring => isOuter(ring) ? ring : ring.reverse()));
  return evenOdd(rings);
}
