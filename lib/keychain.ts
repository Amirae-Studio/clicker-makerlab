import * as THREE from "three";
import {
  type Paths, bounds, extrude, fromPoints, mainContour, offset, resample, solid, subtract, transform,
} from "./geom";
import type { ShellOpts } from "./shell";
import type { Design } from "./types";

type XY = [number, number];
type Vertex = [number, number, number];

/** Local X points out of the wall. Each new layer of the underside advances
 * less than one layer height. A low loop starts flat on the bed, then ramps.
 * Split faces at the crease so long triangulation diagonals cannot turn
 * a section of the underside into a shallow, unsupported overhang. */
function ramp(geometry: THREE.BufferGeometry, back: number, tip: number, lift: number, tapered: boolean) {
  if (lift <= 0) return geometry;
  // At a narrow cup foot a low attachment might start in mid-air.
  // Steepen that ramp until its first 1.5 mm rests on the print bed.
  const slope = tapered && lift - 1.1 * (tip - back) < 4
    ? Math.max(1.1, lift / (tip - back - 1.5)) : 1.1;
  const crease = tip - lift / slope;
  const positions: number[] = [];
  // Skinny triangles can cross the bed line almost at the same point.
  // Share the cut vertex before the 3MF writer rounds to .001 mm.
  const cuts: Vertex[] = [];
  const cut = (y: number): Vertex => {
    const existing = cuts.find(v => Math.abs(v[1] - y) < .002);
    if (existing) return existing;
    const point: Vertex = [crease, y, 0];
    cuts.push(point);
    return point;
  };
  const face = (a: Vertex, b: Vertex, c: Vertex) => {
    if (a === b || a === c || b === c) return;
    const vertices = [a, b, c];
    for (let i = 0; i < 3; i++) {
      const p = vertices[i], q = vertices[(i + 1) % 3];
      if (p[2] || q[2] || (p[0] - crease) * (q[0] - crease) >= 0) continue;
      const y = p[1] + (q[1] - p[1]) * (crease - p[0]) / (q[0] - p[0]);
      const mid = cut(y), r = vertices[(i + 2) % 3];
      face(p, mid, r);
      face(mid, q, r);
      return;
    }
    for (const [x, y, z] of vertices)
      positions.push(x, y, z || Math.max(0, (x - crease) * slope));
  };
  const p = geometry.attributes.position;
  const vertex = (i: number): Vertex => !p.getZ(i) && Math.abs(p.getX(i) - crease) < .001
    ? cut(p.getY(i)) : [p.getX(i), p.getY(i), p.getZ(i)];
  for (let i = 0; i < p.count; i += 3) face(vertex(i), vertex(i + 1), vertex(i + 2));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

/** Orient the arch to the wall's average normal across the attachment,
 * including when the selected direction lands on a rounded corner. */
function frame(outline: Paths, angle: number, radius: number) {
  const { cx, cy } = bounds(outline)!;
  const dx = Math.cos(angle), dy = Math.sin(angle);
  const points = resample(mainContour(outline)!, .25, 1500);
  let index = 0, distance = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i], [u, v] = points[(i + 1) % points.length];
    const side = (x - cx) * dy - (y - cy) * dx;
    const next = (u - cx) * dy - (v - cy) * dx;
    if ((side > 0) === (next > 0)) continue;
    const along = (x - cx) * dx + (y - cy) * dy;
    if (along > distance) { distance = along; index = i; }
  }
  const step = Math.round(radius / .25);
  const [a, b] = points[(index + points.length - step) % points.length];
  const [c, d] = points[(index + step) % points.length];
  const normal = Math.atan2(a - c, d - b);
  return { centre: points[index], angle: Math.cos(normal - angle) > .5 ? normal : angle };
}

export function keychain(outline: Paths, cavity: Paths, d: Design, shellH: number, texture: number, bowl?: ShellOpts["bowl"], lowest = 0,
  /** The solid foot of a cone to hang the loop from: its top, and its radius at each height. */
  foot?: { top: number; radius: (z: number) => number }) {
  const { ring, hole, thick, lift } = d.charm;
  const limit = foot ? foot.top : shellH - .4;
  const thickness = Math.min(thick, limit);
  // A cone is too narrow below its cup, so the slider covers the cup only.
  const start = foot ? 0 : Math.max(0, Math.min(lowest, limit - thickness));
  const raised = start + Math.max(0, limit - thickness - start) * lift;
  // For a low loop on a cup or pot, anchor to the bore where the top of
  // the loop meets the wall. Below this height the vessel only gets narrower.
  if (bowl?.inner) {
    const inset = bowl.depth * Math.max(0, 1 - (raised + thickness) / bowl.height) ** 1.85;
    outline = offset(outline, -inset);
    cavity = offset(cavity, -inset);
  }
  const hold = foot?.radius(raised) ?? 0;
  if (foot) {
    outline = offset(outline, hold - bounds(outline)!.w / 2);
    cavity = [];
  }
  const { centre: [px, py], angle } = frame(outline, d.charm.angle * Math.PI / 180, ring);
  const c = Math.cos(angle), s = Math.sin(angle);
  const local = (x: number, y: number): XY => [(x - px) * c + (y - py) * s, (y - py) * c - (x - px) * s];
  const world = (x: number, y: number): XY => [px + x * c - y * s, py + x * s + y * c];
  const wall = transform(outline, local);
  // A shallow D opening keeps a useful span for a split ring while
  // bringing the tip much closer to the body than a full circular tab.
  const inner = Math.min(hole, ring - 1.2);
  const halfWidth = Math.min(ring - 1.2, inner * 1.5);
  const depth = Math.min(halfWidth, inner * 1.45);
  const reach = depth + Math.max(1.35, (ring - inner) * .9);
  let root = 0;
  for (const [x, y] of resample(mainContour(wall)!, .3, 1200))
    if (Math.abs(y) < halfWidth + .4) root = Math.max(root, x);
  root += texture + (d.starter ? .8 : .25);
  const arch = (width: number, length: number): XY[] => Array.from({ length: 49 }, (_, i) => {
    const a = Math.PI * (i / 48 - .5);
    return [root + length * Math.cos(a), width * Math.sin(a)];
  });
  // A foot narrows further down, so root the end of the ramp deep inside it.
  const back = foot ? -Math.min(8, hold - 1) : -Math.max(3, d.shell.wall + 1.5);
  const outer = fromPoints([[[back, -ring - 1], ...arch(ring, reach), [back, ring + 1]]]);
  const slot = fromPoints([arch(halfWidth, depth)]);
  // Sink both roots into the shell while keeping clear of the moving lid.
  const keepOut = offset(transform(cavity, local), .15);
  const tab = subtract(solid(subtract(outer, keepOut)), slot);
  const box = bounds(tab);
  if (!box || tab.length !== 2) return null;
  const g = extrude(tab, raised + thickness, 0, .42);
  if (!g) return null;
  return {
    footprint: transform(tab, world),
    geo: ramp(g, box.x0, box.x1, raised, !!bowl).rotateZ(angle).translate(px, py, 0),
  };
}
