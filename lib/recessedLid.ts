import * as THREE from "three";
import { mainContour, toPts, type Paths } from "./geom";

/**
 * clicker-top3 is an open patch of the underside, including the fillet,
 * ceiling, chamfer and blind cross. Its outer wall was exported inside out.
 * The 6 mm post and the wall (at least 6.32 mm from the centre) meet only
 * through the ceiling triangles. Correct the wall without flipping the post.
 */
export function prepareRecess(g: THREE.BufferGeometry) {
  const p = g.attributes.position;
  const wall = (i: number) => Math.max(Math.abs(p.getX(i)), Math.abs(p.getY(i))) > 6;
  const tmp = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    if (wall(i) && wall(i + 1) && wall(i + 2)) {
      tmp.fromBufferAttribute(p, i);
      p.setXYZ(i, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
      p.setXYZ(i + 2, tmp.x, tmp.y, tmp.z);
    }
  }
  // The two bed-contact surfaces differ by 0.003 mm in the source.
  // Keep the full cross depth while putting both on the first layer.
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.max(0, p.getZ(i) - .003));
}

/** Stitch the actual STL boundary into the lower face of a sculpted top.
 * Starter silhouettes have one solid contour. No plate spans the pocket. */
export function recessedLid(outline: Paths, z: number, thickness: number, recess: THREE.BufferGeometry,
  [cx, cy]: [number, number], degrees: number, capScale: number) {
  const outer = toPts(mainContour(outline)!).map(([x, y]) => new THREE.Vector2(x, y));
  if (THREE.ShapeUtils.isClockWise(outer)) outer.reverse();
  const pocket = recess.clone();
  const p = pocket.attributes.position;
  const lip = new Map<string, THREE.Vector2>();
  const angle = degrees * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const post = Math.hypot(x, y) < 3.01;
    // Keycap fit changes the post and its cross, never the switch clearance.
    const scale = post ? capScale : 1;
    p.setXY(i, cx + scale * (x * c - y * s), cy + scale * (x * s + y * c));
    if (!post && p.getZ(i) === 0) lip.set(x + "," + y, new THREE.Vector2(p.getX(i), p.getY(i)));
  }
  const azimuth = (v: THREE.Vector2) => Math.atan2(v.y - cy, v.x - cx);
  const rim = [...lip.values()].sort((a, b) => azimuth(a) - azimuth(b));
  const vertices = [...outer, ...rim];
  const pos = Array.from(p.array);
  const emit = (v: THREE.Vector2, h: number) => pos.push(v.x, v.y, h);
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(outer, [rim])) {
    emit(vertices[c], 0); emit(vertices[b], 0); emit(vertices[a], 0);
  }
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(outer, [])) {
    emit(outer[a], thickness); emit(outer[b], thickness); emit(outer[c], thickness);
  }
  outer.forEach((a, i) => {
    const b = outer[(i + 1) % outer.length];
    emit(a, 0); emit(b, 0); emit(b, thickness);
    emit(a, 0); emit(b, thickness); emit(a, thickness);
  });
  const lid = new THREE.BufferGeometry();
  lid.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  lid.translate(0, 0, z);
  lid.computeVertexNormals();
  return lid;
}
