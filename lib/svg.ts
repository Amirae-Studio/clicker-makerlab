import Clipper from "clipper-lib";
import { Color, type ShapePath } from "three";
import { SVGLoader, type StrokeStyle } from "three/examples/jsm/loaders/SVGLoader.js";
import { area, bounds, evenOdd, intersect, SC, subtract, union, type Paths } from "./geom";

type Fills = Map<string, Paths>;
type Style = StrokeStyle & {
  fill: string; fillRule?: string; fillOpacity: number; stroke?: string;
  strokeOpacity: number; opacity?: number; visibility?: string;
};

function append(fills: Fills, color: string, paths: Paths) {
  if (paths.length) fills.set(color, (fills.get(color) ?? []).concat(paths));
}

// Paint in SVG document order. Resolve overlaps before grouping by filament,
// including cases where the same colour occurs both above and below another.
function paint(fills: Fills, color: string, shape: Paths, alpha: number) {
  if (!shape.length || !alpha) return;
  const blends: Fills = new Map();
  let uncovered = shape;
  for (const [base, paths] of fills) {
    if (alpha < 1) {
      const overlap = intersect(paths, shape);
      if (overlap.length) {
        const mixed = new Color(base).convertLinearToSRGB().lerp(new Color(color).convertLinearToSRGB(), alpha);
        append(blends, "#" + mixed.convertSRGBToLinear().getHexString(), overlap);
        uncovered = subtract(uncovered, paths);
      }
    }
    fills.set(base, subtract(paths, shape));
  }
  for (const [key, paths] of blends) append(fills, key, paths);
  append(fills, color, uncovered);
}

function outline(lines: Paths, style: Style, scale: number) {
  const C = Clipper;
  const join = style.strokeLineJoin === "round" ? C.JoinType.jtRound :
    style.strokeLineJoin === "bevel" ? C.JoinType.jtSquare : C.JoinType.jtMiter;
  const end = style.strokeLineCap === "round" ? C.EndType.etOpenRound :
    style.strokeLineCap === "square" ? C.EndType.etOpenSquare : C.EndType.etOpenButt;
  const offset = new C.ClipperOffset(style.strokeMiterLimit, 0.05 * SC);
  for (const line of lines) {
    if (line.length < 2) continue;
    const first = line[0], last = line[line.length - 1];
    offset.AddPath(line, join, first.X === last.X && first.Y === last.Y ? C.EndType.etClosedLine : end);
  }
  const paths: Paths = [];
  offset.Execute(paths, style.strokeWidth * scale * SC / 2);
  return paths;
}

const PAINT = new Set(["display", "visibility", "opacity", "fill", "fill-opacity", "fill-rule", "stroke", "stroke-opacity",
  "stroke-width", "stroke-linejoin", "stroke-linecap", "stroke-miterlimit"]);

/** Rewrite style="fill:…" as plain attributes. A strict CSP (MakerLab's) empties
 * node.style, which would import such pictures in solid black. */
function inlineStyles(doc: Document) {
  for (const node of doc.querySelectorAll("[style]")) {
    for (const rule of node.getAttribute("style")!.split(";")) {
      const at = rule.indexOf(":"), name = rule.slice(0, at).trim().toLowerCase();
      if (at > 0 && PAINT.has(name)) node.setAttribute(name, rule.slice(at + 1).replace(/!important/i, "").trim());
    }
    node.removeAttribute("style");
  }
}

/** Turn user-space clips into sibling shapes so SVGLoader applies the same
 * ancestor transforms to the clipping outline as to the painted object. */
function prepareClips(doc: Document) {
  for (const [i, node] of doc.querySelectorAll("[clip-path]").entries()) {
    const id = node.getAttribute("clip-path")?.match(/^url\(#([^)]*)\)$/)?.[1];
    const clip = id && doc.getElementById(id);
    if (!clip || clip.localName !== "clipPath" || clip.getAttribute("clipPathUnits") === "objectBoundingBox") return false;
    const group = doc.createElementNS("http://www.w3.org/2000/svg", "g");
    group.setAttribute("data-clip-source", String(i));
    group.setAttribute("transform", [node.getAttribute("transform"), clip.getAttribute("transform")].filter(Boolean).join(" "));
    for (const child of clip.children) group.append(child.cloneNode(true));
    node.before(group);
    node.setAttribute("data-clip-target", String(i));
  }
  return true;
}

function perimeter(paths: Paths, w: number, h: number) {
  let length = 0;
  for (const path of paths) {
    let prev = path[path.length - 1];
    for (const p of path) {
      if (p.X === prev.X && (p.X === 0 || p.X === w * SC)) length += Math.abs(p.Y - prev.Y);
      if (p.Y === prev.Y && (p.Y === 0 || p.Y === h * SC)) length += Math.abs(p.X - prev.X);
      prev = p;
    }
  }
  return length;
}

/** Parse flat SVG artwork without rendering pixels. Null requests the raster
 * fallback for effects which cannot be represented as solid filament fills. */
export function readSvg(text: string) {
  if (/<!ENTITY/i.test(text)) throw new Error("SVG entities are unsupported.");
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const root = doc.documentElement;
  if (root.localName !== "svg" || doc.querySelector("parsererror")) throw new Error("Couldn’t read this SVG.");
  if (doc.querySelector("image, text, use, mask, filter, pattern, linearGradient, radialGradient, foreignObject, style, svg svg, [stroke-dasharray]") ||
      doc.querySelectorAll("*").length > 2000 || !prepareClips(doc)) return null;
  inlineStyles(doc);
  for (const node of doc.querySelectorAll('[display="none"], script, metadata, title, desc, clipPath')) node.remove();
  text = new XMLSerializer().serializeToString(root);
  const box = root.getAttribute("viewBox")?.trim().split(/[\s,]+/).map(Number);
  const [x, y, w, h] = box ?? [0, 0, parseFloat(root.getAttribute("width") ?? ""), parseFloat(root.getAttribute("height") ?? "")];
  const viewport = w > 0 && h > 0 && Number.isFinite(w + h);
  const scale = viewport ? 1000 / Math.max(w, h) : 1;
  const width = w * scale, height = h * scale;
  const frame: Paths = [[{ X: 0, Y: 0 }, { X: Math.round(width * SC), Y: 0 },
    { X: Math.round(width * SC), Y: Math.round(height * SC) }, { X: 0, Y: Math.round(height * SC) }]];
  const fills: Fills = new Map(), clips: Fills = new Map();
  const paths = new SVGLoader().parse(text).paths;
  let budget = 500000;
  function flatten(path: ShapePath) {
    return path.subPaths.map((part) => {
      const points = part.getPoints(part.curves.length === 1 && part.curves[0].type === "EllipseCurve" ? 80 : 16);
      budget -= points.length;
      if (budget < 0) throw new Error("Too much detail. Try a simpler SVG or fewer colours.");
      return points.map(p => {
        const X = Math.round((p.x - x) * scale * SC), Y = Math.round((p.y - y) * scale * SC);
        if (!(Math.abs(X) < 1e10 && Math.abs(Y) < 1e10)) throw new Error("Invalid SVG coordinates.");
        return { X, Y };
      });
    });
  }
  for (const path of paths) {
    const node = path.userData.node as Element, style = path.userData.style as Style;
    if (style.visibility === "hidden" || style.opacity === 0) continue;
    const lines = flatten(path);
    const clip = node.closest("[data-clip-source]");
    const filled = style.fillRule === "evenodd" ? evenOdd(lines) : union(lines);
    if (clip) {
      append(clips, clip.getAttribute("data-clip-source")!, filled);
      continue;
    }
    const draw = (color: string, shape: Paths, opacity: number) => {
      for (let el: Element | null = node; el; el = el.parentElement) {
        const id = el.getAttribute("data-clip-target");
        if (id) shape = intersect(shape, clips.get(id) ?? []);
      }
      if (viewport) shape = intersect(shape, frame);
      paint(fills, color, shape, opacity * (style.opacity ?? 1));
    };
    if (style.fill !== "none") draw("#" + path.color.getHexString(), filled, style.fillOpacity);
    if (style.stroke && style.stroke !== "none" && style.strokeWidth > 0) {
      draw("#" + new Color(style.stroke).getHexString(), outline(lines, style, scale), style.strokeOpacity);
    }
    if (fills.size > 64) return null;
  }
  const regions = [...fills].map(([color, raw]) => {
    const p = union(raw);
    return { color, p, count: area(p), edge: perimeter(p, width, height) };
  }).filter(r => r.count > 0).sort((a, b) => b.count - a.count);
  const b = bounds(regions.flatMap(r => r.p));
  if (!b) throw new Error("No visible shapes found. Try another picture or preset.");
  const palette = regions.map(({ color, count }) => {
    const rgb = parseInt(color.slice(1), 16);
    return { r: rgb >> 16, g: (rgb >> 8) & 255, b: rgb & 255, count };
  });
  const layers = regions.map(({ p }, idx) => ({
    idx, d: p.map(line => "M" + line.map(q =>
      `${q.X / SC - (viewport ? 0 : b.x0)} ${q.Y / SC - (viewport ? 0 : b.y0)}`).join("L") + "Z").join(""),
  }));
  const edge = Math.max(...regions.map(r => r.edge));
  const borderLabel = edge > 0 ? regions.findIndex(r => r.edge === edge) : -1;
  return { width: viewport ? width : b.w, height: viewport ? height : b.h, palette, layers, borderLabel };
}
