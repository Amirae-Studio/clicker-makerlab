import { type Paths, fromPoints, offset, union, circle, roundRect, bounds, scale, translate, subtract, stroke } from "./geom";

/** Built-in silhouettes. "traced" follows the artwork itself. */
export type ShapeId =
  | "traced" | "circle" | "squircle" | "heart" | "star" | "gem" | "shield" | "arch"
  | "cloud" | "flower" | "blob" | "egg" | "bubble" | "paw" | "kitty" | "bear"
  | "drop" | "badge" | "leaf" | "ticket" | "diamond" | "moon" | "pill" | "bunny";

export const MAIN_SHAPES: ShapeId[] = ["traced", "circle", "squircle", "heart", "star", "gem", "shield", "arch"];
export const ALL_SHAPES: { id: ShapeId; label: string }[] = [
  { id: "traced", label: "Hug the art" }, { id: "circle", label: "Coin" }, { id: "squircle", label: "Tile" },
  { id: "heart", label: "Love" }, { id: "star", label: "Twinkle" }, { id: "gem", label: "Gem" },
  { id: "shield", label: "Crest" }, { id: "arch", label: "Doorway" }, { id: "cloud", label: "Cloud" },
  { id: "flower", label: "Bloom" }, { id: "blob", label: "Jelly" }, { id: "egg", label: "Egg" },
  { id: "bubble", label: "Chat" }, { id: "paw", label: "Paw" }, { id: "kitty", label: "Kitty" },
  { id: "bear", label: "Teddy" }, { id: "drop", label: "Drop" }, { id: "badge", label: "Seal" },
  { id: "leaf", label: "Leaf" }, { id: "ticket", label: "Ticket" }, { id: "diamond", label: "Kite" },
  { id: "moon", label: "Moon" }, { id: "pill", label: "Pill" }, { id: "bunny", label: "Bunny" },
];

export interface ShapeParams { sides: number; points: number; pinch: number; round: number; stretch: number; seed: number }

const poly = (n: number, f: (t: number) => [number, number]) => {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) out.push(f((i / n) * Math.PI * 2));
  return out;
};

/** A unit silhouette (roughly 2 wide) before sizing. */
function raw(id: ShapeId, p: ShapeParams): Paths {
  switch (id) {
    case "circle": return circle(0, 0, 1, 128);
    case "squircle": {
      const n = 2 + 6 * (1 - p.round);
      return fromPoints([poly(160, (t) => {
        const c = Math.cos(t), s = Math.sin(t);
        return [Math.sign(c) * Math.pow(Math.abs(c), 2 / n), Math.sign(s) * Math.pow(Math.abs(s), 2 / n)];
      })]);
    }
    case "heart": return fromPoints([poly(180, (t) => {
      const x = 16 * Math.pow(Math.sin(t), 3);
      const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      return [x / 16, y / 16];
    })]);
    case "star": {
      const n = Math.max(3, Math.round(p.points)), pts: [number, number][] = [];
      for (let i = 0; i < n * 2; i++) {
        const t = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? p.pinch : 1;
        pts.push([Math.cos(t) * r, Math.sin(t) * r]);
      }
      return rounded(fromPoints([pts]), 0.04 + p.round * 0.2);
    }
    case "gem": {
      const n = Math.max(3, Math.round(p.sides));
      return rounded(fromPoints([poly(n, (t) => [Math.cos(t + Math.PI / 2), Math.sin(t + Math.PI / 2)])]), 0.04 + p.round * 0.3);
    }
    case "shield": return rounded(fromPoints([[[-1, 1], [1, 1], [1, 0.1], [0.75, -0.5], [0, -1.1], [-0.75, -0.5], [-1, 0.1]]]), 0.08 + p.round * 0.2);
    case "arch": return union(roundRect(0, -0.35, 1.6, 1.3, 0.12 * (1 + p.round)), circle(0, 0.3, 0.8, 96));
    case "cloud": return rounded(union(union(circle(-0.55, -0.15, 0.5), circle(0.55, -0.15, 0.5)), union(circle(0, 0.15, 0.62), roundRect(0, -0.35, 1.9, 0.5, 0.25))), 0.06);
    case "flower": {
      const n = Math.max(4, Math.round(p.points + 1));
      let a = circle(0, 0, 0.62);
      for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; a = union(a, circle(Math.cos(t) * 0.58, Math.sin(t) * 0.58, 0.42)); }
      return a;
    }
    case "blob": {
      const k = p.seed * 13.37;
      return fromPoints([poly(160, (t) => {
        const r = 1 + 0.12 * Math.sin(3 * t + k) + 0.08 * Math.sin(5 * t + k * 1.7) + 0.05 * Math.cos(2 * t + k * 0.5);
        return [Math.cos(t) * r, Math.sin(t) * r];
      })]);
    }
    case "egg": return fromPoints([poly(140, (t) => { const y = Math.sin(t); return [Math.cos(t) * 0.78 * (1 - 0.12 * y), y]; })]);
    case "bubble": return union(roundRect(0, 0.12, 2, 1.5, 0.45), fromPoints([[[-0.45, -0.5], [-0.05, -0.5], [-0.6, -0.95]]]));
    case "paw": return union(union(union(circle(0, -0.3, 0.62), circle(-0.72, 0.28, 0.26)), union(circle(-0.27, 0.68, 0.28), circle(0.27, 0.68, 0.28))), circle(0.72, 0.28, 0.26));
    case "kitty": return rounded(union(circle(0, -0.1, 0.9), fromPoints([[[-0.9, 0.1], [-0.75, 1], [-0.2, 0.7]], [[0.9, 0.1], [0.75, 1], [0.2, 0.7]]])), 0.07);
    case "bear": return union(circle(0, -0.1, 0.88), union(circle(-0.68, 0.62, 0.34), circle(0.68, 0.62, 0.34)));
    case "bunny": return union(circle(0, -0.35, 0.75), union(stroke([[-0.32, 0.1], [-0.42, 0.95]], 0.42), stroke([[0.32, 0.1], [0.42, 0.95]], 0.42)));
    case "drop": return fromPoints([poly(140, (t) => { const s = Math.sin(t), c = Math.cos(t); return [c * (1 - s) * 0.62, -s * 0.9 + 0.1]; })]);
    case "badge": {
      const n = Math.max(8, Math.round(p.points * 3));
      return fromPoints([poly(n * 12, (t) => { const r = 1 - 0.06 * (0.5 + 0.5 * Math.cos(n * t)); return [Math.cos(t) * r, Math.sin(t) * r]; })]);
    }
    case "leaf": return fromPoints([poly(140, (t) => [Math.cos(t) * 0.55 * Math.abs(Math.cos(t)) ** 0.2, Math.sin(t)])]);
    case "ticket": return subtract(roundRect(0, 0, 2, 1.1, 0.12), union(circle(-1, 0, 0.22), circle(1, 0, 0.22)));
    case "diamond": return rounded(fromPoints([[[0, 1.1], [0.8, 0.25], [0, -1.1], [-0.8, 0.25]]]), 0.1);
    case "moon": return subtract(circle(0, 0, 1, 120), circle(0.45, 0.25, 0.8, 120));
    case "pill": return roundRect(0, 0, 2, 1, 0.5);
    default: return circle(0, 0, 1);
  }
}

/** Round both convex and concave corners. */
function rounded(a: Paths, r: number) { return offset(offset(offset(a, -r), r * 2), -r); }

/** Silhouette sized so its longest side equals `size` (mm), centred on 0,0. */
export function shapePaths(id: ShapeId, size: number, p: ShapeParams): Paths {
  let a = raw(id, p);
  if (p.stretch !== 1) a = scale(a, p.stretch, 1);
  const b = bounds(a);
  if (!b) return [];
  a = translate(a, -b.cx, -b.cy);
  return scale(a, size / Math.max(b.w, b.h));
}

/** Small SVG preview path for a shape tile (viewBox -1.2..1.2). */
export function shapeIconD(id: ShapeId, p: ShapeParams): string {
  if (id === "traced") return "";
  const a = shapePaths(id, 2, p);
  return a.map((q) => "M" + q.map((v) => `${(v.X / 1000).toFixed(3)} ${(-v.Y / 1000).toFixed(3)}`).join("L") + "Z").join("");
}
