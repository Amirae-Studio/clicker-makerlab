import * as THREE from "three";
import { type Paths, circle, roundRect, union, subtract, toPts, toShapes } from "./geom";

/** Build one closed socket, with ledges at each bore change. The dimensions
 * below are in the OBJ's local XY frame, relative to its mounting flange.
 * A tall base can start the block at `bottom`, inside its solid foot.
 * Keep the two latch pockets below a narrow lip, so the clips can engage. */
export function mxSocket(foot: Paths, plate: number, dome: boolean, fit: number, bottom = 0) {
  const slack = (fit - 1) * 14;
  const neck = 14.14 + slack;
  const opening = roundRect(0, 0, neck, neck, .09);
  const clips = union(roundRect(0, 0, neck + .12, neck + .12, .1),
    roundRect(0, 0, 4.35, 15.3 + slack, .18));
  const pins = [
    ...circle(0, 0, 2.09, 64),
    ...roundRect(-3.77, 2.7, 1.55, 1, .2),
    ...roundRect(2.7, 5.2, 1.55, 1, .2),
  ];
  const rim = dome ? roundRect(0, 0, 20, 20, .6) : roundRect(0, 0, 16 + slack, 17.3 + slack, .4);
  const top = plate + (dome ? 6 : 1.4);
  const positions: number[] = [];
  const face = (paths: Paths, z: number, up: boolean) => {
    if (!paths.length) return;
    const cap = new THREE.ShapeGeometry(toShapes(paths));
    const v = cap.attributes.position, ix = cap.index!;
    for (let i = 0; i < ix.count; i++) {
      const k = ix.getX(up ? i : ix.count - 1 - i);
      positions.push(v.getX(k), v.getY(k), z);
    }
  };
  const sides = (paths: Paths, from: number, to: number, inner: boolean) => {
    for (const ring of paths) {
      const pts = toPts(ring);
      if (inner) pts.reverse();
      pts.forEach(([x, y], i) => {
        const [u, v] = pts[(i + 1) % pts.length];
        positions.push(x,y,from, u,v,from, u,v,to, x,y,from, u,v,to, x,y,to);
      });
    }
  };
  face(foot, bottom, false);
  sides(foot, bottom, top, false);
  let last: Paths = [];
  for (const [hole, from, to] of [
    [pins, plate - 8.04, plate - 5.3],
    [clips, plate - 5.3, plate - 1.3],
    [opening, plate - 1.3, plate - .015],
    [rim, plate - .015, top],
  ] as const) {
    face(subtract(hole, last), from, true);
    face(subtract(last, hole), from, false);
    sides(hole, from, to, true);
    last = hole;
  }
  face(subtract(foot, last), top, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

/** The retaining slot in the MX housing is 5.56 mm wide. Narrow only the
 * outside of the boss to 5.3 mm, preserving the blind cross and chamfer. */
export function relievePost(source: THREE.BufferGeometry, scale: number) {
  const g = source.clone();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), r = Math.hypot(x, p.getY(i));
    if (r > 2.4 && r < 3.01) p.setX(i, x * Math.min(1, 2.65 / (r * scale)));
  }
  g.computeVertexNormals();
  return g;
}
