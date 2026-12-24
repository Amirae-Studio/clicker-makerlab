import * as THREE from "three";
import { extrudeArtwork, mergeSimple, SC, type Paths, type Pt } from "./geom";

// Both reference caps share this section. Heights are measured up from
// the print bed. The small disc stops 0.154 mm short of the cross socket.
export const POST_INSET = 1.044;
export const PAD_HEIGHT = 0.89;
export const PAD_RADIUS = 4.94;
const CEILING = 4.776;
const MOUTH = 14.8;

export function edgeCap(
  outline: Paths,
  bottom: number,
  height: number,
  round: number,
  [cx, cy]: [number, number],
  degrees: number,
  fit: number,
  clearance: boolean,
) {
  const angle = (degrees * Math.PI) / 180,
    c = Math.cos(angle),
    s = Math.sin(angle);
  // Quantize the shared lip once, on the same grid as the traced outline.
  const point = (x: number, y: number): Pt => ({
    X: Math.round((cx + c * x - s * y) * SC),
    Y: Math.round((cy + s * x + c * y) * SC),
  });
  const square = (w: number) => {
    const a = w / 2;
    return [point(-a, -a), point(a, -a), point(a, a), point(-a, a)];
  };
  const post = (rx: number, ry: number) =>
    Array.from({ length: 80 }, (_, i) => {
      const a = (i * Math.PI) / 40;
      return point(rx * Math.cos(a), ry * Math.sin(a));
    });
  const positions: number[] = [];
  const vertex = (p: Pt, z: number) => positions.push(p.X / SC, p.Y / SC, bottom + z);
  // Rings run counter-clockwise. Descending from the ceiling gives the
  // pocket and the blind cross inward-facing walls, ascending gives the boss.
  function wall(a: Pt[], z: number, b: Pt[], h: number) {
    a.forEach((v, i) => {
      const j = (i + 1) % a.length;
      vertex(v, z);
      vertex(a[j], z);
      vertex(b[j], h);
      vertex(v, z);
      vertex(b[j], h);
      vertex(b[i], h);
    });
  }
  function underside(outer: Pt[], z: number, hole?: Pt[]) {
    const vec = (p: Pt) => new THREE.Vector2(p.X, p.Y);
    const points = hole ? [...outer, ...hole] : outer;
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(outer.map(vec), hole ? [hole.map(vec)] : [])) {
      vertex(points[c], z);
      vertex(points[b], z);
      vertex(points[a], z);
    }
  }

  const lip = square(MOUTH),
    roof = square(11.55);
  const plate = extrudeArtwork(outline, height, bottom, round, lip);
  if (!plate) throw new Error("Could not build the picture cap.");
  wall(lip, 1.58, lip, 0);
  wall(roof, CEILING, lip, 1.58);

  // The Cherry housing has a narrow slot across X. Relieve that side
  // of the post only, keeping the cross and its scale independent.
  const ry = 2.98 * fit,
    rx = clearance ? Math.min(2.65, ry) : ry;
  const shaft = post(rx, ry),
    root = post(4.05 * fit, 4.05 * fit);
  underside(roof, CEILING, root);
  wall(shaft, POST_INSET, shaft, 4.14);
  wall(shaft, 4.14, root, CEILING);
  const a = 2.05 * fit,
    b = 0.725 * fit;
  const cross = [
    point(-b, -a),
    point(b, -a),
    point(b, -b),
    point(a, -b),
    point(a, b),
    point(b, b),
    point(b, a),
    point(-b, a),
    point(-b, b),
    point(-a, b),
    point(-a, -b),
    point(-b, -b),
  ];
  underside(shaft, POST_INSET, cross);
  wall(cross, CEILING, cross, POST_INSET);
  underside(cross, CEILING);
  const pocket = new THREE.BufferGeometry();
  pocket.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  return mergeSimple([plate, pocket]);
}
