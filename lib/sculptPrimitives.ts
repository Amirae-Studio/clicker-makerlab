import * as THREE from "three";
import { fromPoints, mergeSimple, resample, type Paths } from "./geom";

export type XY = [number, number];
export type XYZ = [number, number, number];
export const tau = 2 * Math.PI;

// Sweep a closed section between two shared poles. The cosine spacing gives
// small steps around rolled edges while keeping the centre of each blade light.
export function loft(rows: number, sides: number, point: (t: number, angle: number) => XYZ) {
  const vertices: number[] = [], faces: number[] = [];
  const index = (i: number, j: number) => i === 0 ? 0 : i === rows ? 1 + (rows - 1) * sides : 1 + (i - 1) * sides + j % sides;
  for (let i = 0; i <= rows; i++) {
    const t = .5 - .5 * Math.cos(Math.PI * i / rows);
    for (let j = 0; j < sides; j++) {
      if (j === 0 || (i > 0 && i < rows)) vertices.push(...point(t, tau * j / sides));
      if (i === rows) continue;
      const a = index(i, j), b = index(i, j + 1), c = index(i + 1, j + 1), d = index(i + 1, j);
      if (i > 0) faces.push(a, b, c);
      if (i + 1 < rows) faces.push(a, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return geo;
}

// The cap and the matching socket rim share one contour. Keep the control
// points in local coordinates so the whole character scales with the switch.
export function contour(points: XY[]): Paths {
  const spline = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)), true);
  return fromPoints([spline.getPoints(points.length * 10).map(p => [p.x, p.y])]);
}

// Loft closed rings from a flat underside to one shared crown vertex.
// Every section is a proper solid, including the fluted folds of the bao.
export function pillow(outline: Paths, center: XY, z: number, rise: number, style?: "bao" | "cushion" | "heart" | "bunny" | "palm") {
  const rim = resample(outline[0], .48, 320);
  const n = rim.length, steps = style === "bao" ? 60 : 44;
  const mean = rim.reduce((sum, [x, y]) => sum + Math.hypot(x - center[0], y - center[1]), 0) / n;
  const verts: number[] = [], faces: number[] = [];
  for (let i = 0; i < steps; i++) {
    const a = i / steps * Math.PI / 2, r = Math.cos(a);
    for (let j = 0; j < n; j++) {
      const x = rim[j][0] - center[0], y = rim[j][1] - center[1];
      const t = Math.sin(a), distance = Math.hypot(x, y);
      let radius = r, height = t;
      if (style === "bao") {
        // Folds gather into a dimple. The phase changes with latitude so the
        // ridges twist towards the knot while the bottom stays circular.
        const theta = Math.atan2(y, x);
        const phase = 10 * theta + 3.6 * r + .35 * Math.sin(3 * theta);
        const crease = (.5 + .5 * Math.cos(phase)) ** 3;
        const envelope = Math.sin(Math.PI * r) * (1 - r ** 3);
        radius *= 1 - .125 * crease * envelope;
        height += (.04 - .17 * crease) * envelope - .1 * Math.exp(-90 * r * r);
      } else if (style === "cushion" || style === "heart" || style === "palm") {
        // Relax the silhouette toward a circle up the loft, so concave
        // corners die away before reaching the centre of the cushion.
        const blend = (1 - r) ** 1.6;
        radius *= 1 + blend * (mean / distance - 1);
        if (style === "heart") {
          const u = x * radius / mean, v = y * radius / mean;
          height *= 1 - .23 * Math.exp(-10 * u*u - 5 * (v - .78) ** 2)
            + .135 * u*u * Math.exp(-5 * (v - .32) ** 2);
        }
        if (style === "palm") height *= 1 - .12 * Math.exp(-30 * (x * radius / mean)**2 - 10 * (y * radius / mean + .6)**2);
      } else if (style === "bunny") {
        const u = x * r / mean, v = y * r / mean;
        height += .14 * t * Math.exp(-19 * (Math.abs(u) - .31) ** 2 - 16 * (v - .04) ** 2);
      }
      verts.push(center[0] + x * radius, center[1] + y * radius, z + rise * height);
      const p = i * n + j, q = i * n + (j + 1) % n;
      if (i + 1 < steps) faces.push(p, q, q + n, p, q + n, p + n);
      else faces.push(p, q, n * steps);
      if (!i) faces.push(q, p, n * steps + 1);
    }
  }
  const summit = style === "bao" ? .9 : style === "bunny" ? 1.022 : style === "heart" ? .989 : 1;
  verts.push(...center, z + rise * summit, ...center, z);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return geo;
}

export function bead(at: XYZ, radii: XYZ, tilt = 0) {
  return new THREE.SphereGeometry(1, 32, 20).scale(...radii).rotateY(tilt).translate(...at);
}

export function cord(points: XYZ[], radius: number) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const tube = new THREE.TubeGeometry(curve, 48, radius, 16);
  // The round ends overlap the tube. Close its cuts along the actual
  // tube rings so even curved strokes have watertight ends.
  const idx = tube.index!;
  const indices = Array.from(idx.array);
  for (let i = 1; i < 15; i++) {
    const end = 48 * 17;
    indices.push(0, i, i + 1, end, end + i + 1, end + i);
  }
  tube.setIndex(indices);
  const r: XYZ = [radius, radius, radius];
  return mergeSimple([tube, bead(points[0], r), bead(points[points.length - 1], r)]);
}


// Revolve a bottom-to-top section about the switch axis.
export function turned(section: XY[], segments = 128) {
  const mesh = new THREE.LatheGeometry(section.map(p => new THREE.Vector2(...p)), segments);
  // At each pole the default lathe makes a quad with a collapsed edge.
  // Keep just the triangle spanning the ring, so the exported fan is closed.
  const stride = 6 * (section.length - 1);
  mesh.setIndex(Array.from(mesh.index!.array).filter((_, i) => i % stride >= 3 && i % stride < stride - 3));
  return mesh.rotateX(Math.PI / 2);
}

// Sweep an arbitrary closed section around the vertical axis. Each ring
// shares its seam. The callback supports non-circular and textured sections.
export function mould(section: XY[], samples = 160, shape?: (radius: number, z: number, angle: number) => XY) {
  const xyz: number[] = [], index: number[] = [];
  const n = section.length;
  for (let i = 0; i < samples; i++) {
    const a = i * tau / samples;
    for (let j = 0; j < n; j++) {
      const [r, z] = section[j];
      const [x, h] = shape ? shape(r, z, a) : [r, z];
      xyz.push(x * Math.cos(a), x * Math.sin(a), h);
      const v = i * n, w = (i + 1) % samples * n, k = (j + 1) % n;
      index.push(v + j, w + j, w + k, v + j, w + k, v + k);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function ovalSection(r: number, z: number, w: number, h: number, steps = 20): XY[] {
  return Array.from({ length: steps }, (_, i) => [r + w * Math.cos(tau * i / steps), z + h * Math.sin(tau * i / steps)]);
}

// Index upward-facing triangles in XY so even a dense decoration can
// follow the height of several overlapping branches in the same pass.
export function crownHeight(domes: THREE.BufferGeometry[], floor: number) {
  type Triangle = { x: number; y: number; z: number; ax: number; ay: number; az: number;
    bx: number; by: number; bz: number; det: number };
  const bins = new Map<number, Triangle[]>();
  const cell = (x: number) => Math.floor(x / 2);
  for (const g of domes) {
    const p = g.attributes.position, index = g.index!;
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
      const x = p.getX(a), y = p.getY(a), z = p.getZ(a);
      const ax = p.getX(b) - x, ay = p.getY(b) - y, az = p.getZ(b) - z;
      const bx = p.getX(c) - x, by = p.getY(c) - y, bz = p.getZ(c) - z;
      const det = ax * by - ay * bx;
      if (det <= 0) continue;
      const t = { x, y, z, ax, ay, az, bx, by, bz, det };
      for (let u = cell(x + Math.min(0, ax, bx)); u <= cell(x + Math.max(0, ax, bx)); u++) {
        for (let v = cell(y + Math.min(0, ay, by)); v <= cell(y + Math.max(0, ay, by)); v++) {
          const id = u * 1024 + v;
          if (!bins.has(id)) bins.set(id, []);
          bins.get(id)!.push(t);
        }
      }
    }
  }
  return (x: number, y: number) => {
    let h = floor;
    for (const t of bins.get(cell(x) * 1024 + cell(y)) ?? []) {
      const dx = x - t.x, dy = y - t.y;
      const a = (dx * t.by - dy * t.bx) / t.det;
      const b = (dy * t.ax - dx * t.ay) / t.det;
      if (a >= -1e-6 && b >= -1e-6 && a + b <= 1.000001) h = Math.max(h, t.z + a * t.az + b * t.bz);
    }
    return h;
  };
}

/** Rounded lumps packed at random, 0 between them and up to 1 on top. Those
 * lower than `least` may be left out, which is faster. */
export function crumbs(x: number, y: number, z: number, least = 0) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  let high = 0;
  for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (let c = k - 1; c <= k + 1; c++) {
    let n = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c, 1440662683);
    n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16;
    // The bytes of the hash give the place and size of the lump in this cell.
    const size = .5 + .42 * (n >>> 24) / 255;
    if (size <= high || size < least) continue;
    const u = x - a - (n & 255) / 255, v = y - b - (n >>> 8 & 255) / 255, w = z - c - (n >>> 16 & 255) / 255;
    const d = (u * u + v * v + w * w) / (size * size);
    if (d < 1) high = Math.max(high, size * (1 - d));
  }
  return high;
}

// One closed capsule. Small enough that sixty of them stay light.
export function sprinkle(a: XYZ, b: XYZ, r: number) {
  const from = new THREE.Vector3(...a), axis = new THREE.Vector3(...b).sub(from);
  const g = new THREE.SphereGeometry(r, 10, 8).rotateX(Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) > .001) p.setZ(i, p.getZ(i) + axis.length());
  // The sphere's poles have collapsed quads. Drop them to keep the edges paired.
  const index = Array.from(g.index!.array), kept: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const [u, v, w] = [0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(p, index[i + j]));
    if (u.distanceTo(v) > 1e-5 && v.distanceTo(w) > 1e-5 && u.distanceTo(w) > 1e-5) kept.push(index[i], index[i + 1], index[i + 2]);
  }
  g.setIndex(kept);
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis.normalize())).translate(...a);
}
