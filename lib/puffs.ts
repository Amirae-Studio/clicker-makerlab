/**
 * Puff Star and Sweet Heart: a low, cushioned button in a matching shell.
 * Everything is laid out in template units, `k` mm each, with +y towards the
 * keychain loop. The face looks straight up.
 */
import * as THREE from "three";
import type { Part } from "./build";
import { SC, circle, bounds, extrude, fromPoints, inside, mergeSimple, offset, resample, subtract, transform, union, type Paths } from "./geom";
import { bead, contour, cord, crownHeight, sprinkle, tau, type XY, type XYZ } from "./sculptPrimitives";
import type { Puff, SculptOptions } from "./starters";
import type { Design } from "./types";

type Mesh = THREE.BufferGeometry;
type Add = (key: string, name: string, color: string, pieces: Mesh[], stage?: Part["stage"]) => void;
const { sin, cos, abs, hypot, min, exp, PI } = Math;
const { smoothstep, lerp } = THREE.MathUtils;
const sides = [-1, 1];

/* ---------------- outlines ---------------- */

/** Half the width of an arm, how far it reaches and how deep the corners between them lie. */
const ARMS: Record<SculptOptions["puffShape"], [side: number, shoulder: number, tip: number, corner: number]> = {
  Classic: [5.1, 19, 22.8, 12.8], Chubby: [5.7, 18.4, 22.8, 13.9], Slender: [3.2, 19.8, 24.2, 12.5],
};
export function starOutline(shape: SculptOptions["puffShape"] = "Classic"): Paths {
  const [side, shoulder, tip, corner] = ARMS[shape], points: XY[] = [], q = corner / 15.822;
  for (let i = 0; i < 5; i++) {
    const a = i * tau / 5;
    for (const [x, y] of [[side, shoulder], [0, tip], [-side, shoulder], [-9.3 * q, 12.8 * q]])
      points.push([x * cos(a) - y * sin(a), x * sin(a) + y * cos(a)]);
  }
  return contour(points);
}

const HEARTS: Record<SculptOptions["puffShape"], XY[]> = {
  Classic: [[0, 11.8], [-6, 16.7], [-13, 17.3], [-19, 13.2], [-21, 5.3], [-18, -4.4], [-10, -13.3], [0, -19.3]],
  Chubby: [[0, 13.6], [-5.8, 17], [-13, 17.2], [-19.2, 12.6], [-21, 4.4], [-18.6, -5.4], [-11, -13.6], [0, -17.6]],
  Slender: [[0, 11.4], [-5.2, 17.3], [-11.4, 18.4], [-17, 14.8], [-18.8, 6.6], [-15.8, -4], [-8.4, -14.4], [0, -21.6]],
};
export function heartOutline(shape: SculptOptions["puffShape"] = "Classic"): Paths {
  const left = HEARTS[shape];
  return contour([...left, ...left.slice(1, -1).reverse().map(([x, y]): XY => [-x, y])]);
}
export const puffOutline = (id: Puff, shape: SculptOptions["puffShape"]) => id === "star" ? starOutline(shape) : heartOutline(shape);

/* ---------------- tops ---------------- */

/** How a top is shaped at a ring that is `r` of the way out: how far it has turned round, and its height from 0 to 1. */
type Ring = { r: number; round: number; height: (x: number, y: number) => number; facet?: number };

/** Loft rings of the outline from a flat underside to one shared peak. */
function dome(outline: Paths, z: number, rise: number, rings: Ring[], corners = 0) {
  const rim = resample(outline[0], .48, 320), n = rim.length;
  const mean = rim.reduce((sum, [x, y]) => sum + hypot(x, y), 0) / n;
  // A cut gem keeps only a few corners of the outline and runs straight between them.
  const cut = corners ? facets(rim, corners) : rim;
  const verts: number[] = [], faces: number[] = [];
  rings.forEach(({ r, round, height, facet = 0 }, i) => {
    for (let j = 0; j < n; j++) {
      const [x, y] = [0, 1].map(axis => lerp(rim[j][axis], cut[j][axis], facet));
      const q = r * lerp(1, mean / hypot(x, y), round);
      verts.push(x * q, y * q, z + rise * height(x * q / mean, y * q / mean));
      const a = i * n + j, b = i * n + (j + 1) % n;
      if (i + 1 < rings.length) faces.push(a, b, b + n, a, b + n, a + n);
      else faces.push(a, b, n * rings.length);
      if (!i) faces.push(b, a, n * rings.length + 1);
    }
  });
  verts.push(0, 0, z + rise * rings[rings.length - 1].height(0, 0), 0, 0, z);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

/** Straighten the outline between its `count` most telling points: the tips and the corners between them. */
function facets(rim: XY[], count: number): XY[] {
  const n = rim.length, far = rim.map(([x, y]) => hypot(x, y));
  const top = rim.reduce((best, [x, y], i) => abs(x) < .6 && y > 0 && (best < 0 || abs(x) < abs(rim[best][0])) ? i : best, -1);
  const at = Array.from({ length: count }, (_, i) => {
    const middle = Math.round(top + i * n / count), reach = Math.round(n / count / 3);
    let best = middle;
    // Star points are the farthest and nearest around. The rest are evenly spaced.
    if (count === 10) for (let j = middle - reach; j <= middle + reach; j++) {
      const now = far[(j + n) % n], was = far[(best + n) % n];
      if (i % 2 ? now < was - 1e-6 : now > was + 1e-6) best = j;
    }
    return best;
  });
  const out: XY[] = Array.from({ length: n }, () => [0, 0]);
  at.forEach((a, i) => {
    const b = i + 1 < count ? at[i + 1] : at[0] + n, p = rim[(a + n) % n], q = rim[(b + n) % n];
    for (let j = a; j < b; j++) out[(j + n) % n] = [0, 1].map(axis => lerp(p[axis], q[axis], (j - a) / (b - a))) as XY;
  });
  return out;
}

/** The dent between two arms, or in the cleft of a heart, in units of the mean radius. */
function crease(id: Puff, x: number, y: number) {
  const r = hypot(x, y);
  if (id === "heart") return .26 * exp(-12 * x * x - 4.5 * (y - .82) ** 2) - .07 * exp(-9 * (abs(x) - .46) ** 2 - 7 * (y - .34) ** 2);
  // Every fifth of a turn, starting between the two upper arms.
  return .15 * exp(-9 * (1 - cos(5 * Math.atan2(x, y) + PI)) / 2) * smoothstep(r, .22, .75);
}

/** Rings for each style of top. `face` is 1 where the features go, so they get a smooth place to sit. */
function rings(id: Puff, style: SculptOptions["puffTop"], face: (x: number, y: number) => number, edged = false): Ring[] {
  // The pattern stops short of an edging, which needs an even bed.
  const [start, full] = edged ? [.74, .9] : [.3, .66];
  const count = style === "Quilted" || style === "Ripple" ? 76 : 48;
  if (style === "Gem") {
    // Up the girdle, over a cut bevel, then flat to the table of a heart or on to the point of a star.
    const knots = id === "star" ? [[1, 0, 0], [.985, .16, 0], [.9, .33, .85], [.45, .73, 1], [.12, .985, 1], [.02, 1, 1]]
      : [[1, 0, 0], [.985, .16, 0], [.9, .36, .5], [.6, .9, 1], [.55, .93, 1], [.02, 1, 1]];
    return knots.slice(1).flatMap(([r, h, f], i) => {
      const [r0, h0, f0] = knots[i], steps = i < 1 ? 2 : 8;
      return Array.from({ length: steps }, (_, j) => [lerp(r0, r, j / steps), lerp(h0, h, j / steps), lerp(f0, f, j / steps)]);
    }).concat([knots[knots.length - 1]]).map(([r, h, facet]) => ({ r, round: 0, facet, height: () => h }));
  }
  return Array.from({ length: count }, (_, i) => {
    const a = i / count * PI / 2, r = cos(a), high = sin(a);
    // Relax towards a circle on the way up, so the corners die away before the middle.
    return { r, round: (1 - r) ** 1.6, height: (x, y) => {
      const plain = 1 - face(x, y);
      let h = high * (1 - crease(id, x, y));
      if (style === "Quilted") {
        const groove = [x + y, x - y].reduce((sum, u) => sum + exp(-(((u / .36 - Math.round(u / .36)) * .36 / .05) ** 2)), 0);
        h -= .15 * min(1.25, groove) * plain * smoothstep(high, start, full);
      }
      if (style === "Ripple") h -= .1 * (.5 + .5 * cos(tau * 5.5 * r)) * plain * smoothstep(high, start, full);
      return h;
    } };
  });
}

/* ---------------- surface ---------------- */

/** Lay things on the finished top. Whatever is below `reach` goes down into
 * the shell on a full press, so it slides inwards until it is within the lid. */
function surface(domes: Mesh[], floor: number, k: number, lid: Paths, reach: number) {
  const height = crownHeight(domes, floor);
  const at = (x: number, y: number, lift = 0): XYZ => [x * k, y * k, height(x * k, y * k) + lift * k];
  const normal = (x: number, y: number) => {
    const e = .8, [l, r, b, t] = [[-e, 0], [e, 0], [0, -e], [0, e]].map(([u, v]) => at(x + u, y + v)[2]);
    return new THREE.Vector3(l - r, b - t, 2 * e * k).normalize();
  };
  const up = new THREE.Vector3(0, 0, 1), core = min(...lid[0].map(p => hypot(p.X, p.Y))) / SC - .05;
  const clears = (g: Mesh) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++)
      if (p.getZ(i) <= reach && hypot(p.getX(i), p.getY(i)) > core && !inside(lid, p.getX(i), p.getY(i))) return false;
    return true;
  };
  /** Set shapes that belong together at one spot, and tell where that ended up. */
  const settle = (pieces: Mesh[], x: number, y: number, lay: (g: Mesh, x: number, y: number) => Mesh): { pieces: Mesh[]; x: number; y: number } => {
    for (let i = 0; ; i++) {
      const laid = pieces.map(g => lay(g.clone(), x, y));
      if (i > 40 || laid.every(clears)) return { pieces: laid, x, y };
      x *= .97; y *= .97;
    }
  };
  /** Stand shapes on the skin, tipped `lean` of the way towards its normal. */
  const stand = (pieces: Mesh[], x: number, y: number, turn = 0, lean = 1) => settle(pieces, x, y, (g, u, v) => g.scale(k, k, k).rotateZ(turn)
    .applyQuaternion(new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(up, normal(u, v)), lean)).translate(...at(u, v)));
  return {
    at, normal, clears, stand,
    place: (g: Mesh, x: number, y: number, turn = 0) => stand([g], x, y, turn).pieces[0],
    /** Wrap finely divided shapes over the skin. */
    drape: (pieces: Mesh[], x: number, y: number, turn: number) => settle(pieces, x, y, (g, u, v) => {
      const p = g.rotateZ(turn).attributes.position;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, ...at(u + p.getX(i), v + p.getY(i), p.getZ(i)));
      g.computeVertexNormals();
      return g;
    }),
    line: (points: XY[], r: number, lift = 0) => cord(points.map(([x, y]) => at(x, y, lift)), r * k),
  };
}
type Surface = ReturnType<typeof surface>;

/** A small raised star or heart, `size` from its middle to its tip. */
const badge = (id: Puff, size: number, high: number) =>
  dome(transform(puffOutline(id, "Chubby"), (x, y) => [x * size / 21, y * size / 21]), -.9, high + .9, rings(id, "Soft", () => 0).filter((_, i) => i % 3 === 0));

/* ---------------- face ---------------- */

function expression(face: SculptOptions["face"], c: Design["colors"], add: Add, on: Surface, y0: number, f: number) {
  if (face === "None") return;
  const ink: Mesh[] = [], blush: Mesh[] = [], light: Mesh[] = [];
  const oval = (x: number, y: number, w: number, h: number, d: number, turn = 0) =>
    on.place(bead([0, 0, 0], [w * f, h * f, d * f]), x * f, y0 + y * f, turn);
  const line = (points: XY[], r = .56) => on.line(points.map(([x, y]) => [x * f, y0 + y * f]), r * f);
  const arc = (x: number, y: number, w: number, h: number, r?: number) => line([-1, -.55, 0, .55, 1].map(t => [x + w * t, y + h * (1 - t * t)]), r);
  const shape = (id: Puff, x: number, y: number, size: number) => on.place(badge(id, size * f, .62 * f), x * f, y0 + y * f);
  const X = 6.1;
  for (const s of sides) {
    const x = X * s, wink = face === "Wink" && s > 0;
    if (face === "Sleepy") ink.push(arc(x, .55, 1.95, -1.35));
    else if (face === "Joyful" || wink) ink.push(arc(x, -.7, 1.95, 1.7));
    else if (face === "Lovestruck") blush.push(shape("heart", x, .2, 2.75));
    else if (face === "Starry") light.push(shape("star", x, .2, 2.95));
    else {
      const [w, h] = face === "Excited" ? [2.05, 2.35] : face === "Shy" || face === "Minimal" ? [1.2, 1.4] : [1.62, 1.95];
      ink.push(oval(x, 0, w, h, 1.15));
      if (face !== "Minimal") {
        light.push(on.place(bead([-.34 * w * f, .4 * h * f, .82 * f], [.36 * w * f, .34 * h * f, .5 * f]), x * f, y0));
        if (face !== "Shy") light.push(on.place(bead([.4 * w * f, -.42 * h * f, .74 * f], [.2 * w * f, .19 * h * f, .42 * f]), x * f, y0));
      }
      if (face === "Grumpy") ink.push(line([[x - s * 1.6, 2.5], [x, 2.95], [x + s * 1.7, 3.8]], .5));
    }
    if (face !== "Minimal") blush.push(face === "Shy" ? oval(s * 9.1, -2.4, 2.5, 1.35, .8) : oval(s * 9.7, -2.7, 1.85, 1.15, .8, s * .1));
  }
  if (face === "Joyful" || face === "Excited") {
    // An open mouth: flat along the top, with the tongue at the bottom.
    const w = 2.1 * f, points: XY[] = Array.from({ length: 21 }, (_, i) => { const a = PI + PI * i / 20; return [w * cos(a), 1.15 * w * sin(a)]; });
    ink.push(on.place(extrude(offset(offset(fromPoints([points]), -.3 * f), .3 * f), 1.4 * f, -.85 * f, .25 * f)!, 0, y0 - 1.35 * f));
    blush.push(on.place(bead([0, -1.5 * f, .42 * f], [1.05 * f, .62 * f, .42 * f]), 0, y0 - 1.35 * f));
  } else if (face === "Grumpy") ink.push(arc(0, -2.8, 1.8, 1.2));
  else if (face === "Shy") ink.push(...sides.map(s => arc(s * .91, -1.95, .95, -.55, .42)));
  else if (face !== "Minimal") {
    ink.push(arc(0, -1.2, 1.95, -1.35));
    if (face === "Silly") blush.push(oval(.5, -3.15, 1.05, 1.35, .95));
  }
  add("face", "Face", c.detail, ink);
  add("blush", face === "Lovestruck" ? "Heart eyes and cheeks" : "Cheeks", c.accent, blush);
  add("glints", face === "Starry" ? "Star eyes" : "Eye highlights", c.cream, light);
}

/* ---------------- edge ---------------- */

/** A closed cord with a twist in it, along points on the skin. */
function rope(points: XYZ[], r: number) {
  const n = points.length, round = 12, verts: number[] = [], faces: number[] = [];
  const turns = Math.round(n / 9);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = points[i], [a, b] = points[(i + n - 1) % n], [u, v] = points[(i + 1) % n];
    const l = hypot(u - a, v - b), nx = (v - b) / l, ny = (a - u) / l;
    for (let j = 0; j < round; j++) {
      const t = tau * j / round, q = r * (1 + .13 * cos(2 * t + tau * turns * i / n));
      verts.push(x + nx * q * cos(t), y + ny * q * cos(t), z + q * sin(t));
      const p = i * round, w = (i + 1) % n * round, m = (j + 1) % round;
      faces.push(p + j, w + j, w + m, p + j, w + m, p + m);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

function edging(style: SculptOptions["puffEdge"], lid: Paths, color: string, add: Add, on: Surface, k: number) {
  if (style === "None") return;
  const path = offset(lid, -(style === "Stitches" ? 3.3 : 2.7) * k)[0];
  if (!path) return;
  const fine = resample(path, .25, 2000), n = fine.length;
  const length = fine.reduce((sum, [x, y], i) => sum + hypot(x - fine[(i + 1) % n][0], y - fine[(i + 1) % n][1]), 0);
  const count = Math.round(length / (style === "Stitches" ? 3.5 : 2.45) / k);
  const along = (count: number, i: number) => { const [x, y] = fine[(Math.round(i * n / count) + n) % n]; return on.at(x / k, y / k); };
  if (style === "Rope") return add("edge", "Rope edge", color, [rope(Array.from({ length: 360 }, (_, i) => along(360, i)), .84 * k)]);
  add("edge", style, color, Array.from({ length: count }, (_, i) => style === "Pearls"
    ? new THREE.SphereGeometry(1.06 * k, 16, 12).rotateX(PI / 2).translate(...along(count, i))
    : sprinkle(along(count, i - .29), along(count, i + .29), .52 * k)));
}

/* ---------------- things to wear ---------------- */

/** Where the accessory sits, how it is turned, and how much room it needs. */
const SEATS: Record<Puff, Record<Exclude<SculptOptions["puffCharm"], "None">, [x: number, y: number, turn: number, room: number]>> = {
  star: { Bow: [0, 12, 0, 7.4], Crown: [0, 10.6, 0, 7.4], Flower: [4.6, 9.4, .3, 5.8], Star: [4.6, 9.2, -.25, 5.6], Heart: [4.6, 9.2, -.3, 5.6], Moon: [0, 11.4, .25, 6.2], Plaster: [-8.6, 5.4, .55, 5.6] },
  heart: { Bow: [9.4, 9, -.34, 7.6], Crown: [0, 7.8, 0, 7.2], Flower: [9.8, 9, .3, 5.8], Star: [9.8, 9, -.25, 5.6], Heart: [9.8, 9, -.3, 5.6], Moon: [9.6, 8.8, -.2, 6.2], Plaster: [-10.2, 9, .6, 5.6] },
};

function wear(id: Puff, charm: SculptOptions["puffCharm"], c: Design["colors"], add: Add, on: Surface): { x: number; y: number; room: number } | null {
  if (charm === "None") return null;
  const [x, y, turn, room] = SEATS[id][charm];
  let draped = false;
  const make = (): [name: string, color: string, pieces: Mesh[]][] => {
    if (charm === "Bow") {
      const loops = sides.map(s => {
        const g = new THREE.SphereGeometry(1, 32, 20), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const u = p.getX(i), v = p.getY(i), w = p.getZ(i), out = (1 + u * s) / 2;
          // Pinched at the knot, full at the end, with a fold down the middle.
          p.setXYZ(i, s * (.3 + 5.5 * out), v * (1 + 2.5 * out ** .8), .2 + w * (.95 + .75 * sin(PI * out)) - (w > 0 ? .42 * out * exp(-18 * v * v) : 0));
        }
        g.computeVertexNormals();
        return g;
      });
      const tails = sides.map(s => cord([[s * .3, -.4, .1], [s * 1.7, -2.6, -.1], [s * 2.7, -4.5, -.5]], .92));
      return [["Bow", c.extra, [...loops, ...tails]], ["Bow knot", c.sprinkle, [bead([0, 0, .55], [1.45, 1.6, 1.5])]]];
    }
    if (charm === "Crown") {
      const crown = fromPoints([[[-5, -2.4], [5, -2.4], [5.9, 3.1], [2.75, .9], [0, 4.7], [-2.75, .9], [-5.9, 3.1]]]);
      return [["Crown", c.sprinkle, [extrude(offset(offset(crown, -.3), .75), 2.7, -1.3, .5)!, ...[[-5.9, 3.4], [0, 5], [5.9, 3.4]].map(([u, v]) => bead([u, v, .55], [1.05, 1.05, 1.05]))]],
        ["Crown jewels", c.extra, [[-3.2, -1], [0, -.8], [3.2, -1]].map(([u, v], i) => bead([u, v, 1.3], i === 1 ? [1, 1.25, .75] : [.72, .72, .65]))]];
    }
    if (charm === "Flower") return [
      ["Flower", c.extra, Array.from({ length: 5 }, (_, i) => bead([0, 0, 0], [1.72, 2.05, 1.15]).translate(0, 2.35, .45).rotateZ(i * tau / 5))],
      ["Flower centre", c.sprinkle, [bead([0, 0, .85], [1.45, 1.45, 1.1])]]];
    if (charm === "Star") return [["Little star", c.sprinkle, [badge("star", 4.7, 1.9)]]];
    if (charm === "Heart") return [["Little heart", c.extra, [badge("heart", 4.7, 1.9)]]];
    if (charm === "Moon") {
      const moon = offset(offset(subtract(circle(0, 0, 5, 96), circle(2.5, 1.2, 4.2, 96)), -.35), .35);
      return [["Moon", c.sprinkle, [extrude(moon, 2.9, -1.3, .75)!, badge("star", 1.75, 1.35).translate(2.5, 1.5, 0)]]];
    }
    draped = true;
    const strip = (w: number, h: number, high: number, power: number) => {
      // A finely divided pad with rounded corners, so it can follow the skin.
      const g = new THREE.SphereGeometry(1, 48, 32).rotateX(PI / 2), p = g.attributes.position;
      const ease = (u: number, e: number) => Math.sign(u) * abs(u) ** e;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, w * ease(p.getX(i), power), h * ease(p.getY(i), power), high * p.getZ(i));
      return g;
    };
    return [["Plaster", c.extra, [strip(5.8, 2.05, .95, .62)]], ["Plaster pad", c.cream, [strip(1.95, 1.7, 1.35, .6)]]];
  };
  const items = make(), all = items.flatMap(([, , pieces]) => pieces);
  const seat = draped ? on.drape(all, x, y, turn) : on.stand(all.map(g => g.scale(1.2, 1.2, 1.2)), x, y, turn, .85);
  items.forEach(([name, color, pieces], i) => add("charm" + (i ? "-detail" : ""), name, color, seat.pieces.splice(0, pieces.length)));
  return { x: seat.x, y: seat.y, room };
}

/* ---------------- confetti ---------------- */

function confetti(s: SculptOptions, c: Design["colors"], add: Add, on: Surface, lid: Paths, k: number, taken: (x: number, y: number, room: number) => boolean) {
  const kind = s.puffBits;
  if (kind === "None") return;
  const badges = kind === "Stars" || kind === "Hearts", space = badges ? 4.1 : kind === "Sprinkles" ? 3.6 : 3;
  const room = badges ? 1.7 : kind === "Sprinkles" ? 1.5 : 1.1, sites: XYZ[] = [], batches: Mesh[][] = [[], []];
  const zone = offset(lid, -((s.puffEdge === "None" ? 2.2 : 4.5) + room) * k);
  const piece = badges ? badge(kind === "Stars" ? "star" : "heart", 1.85, .8) : null;
  for (let i = 1; sites.length < s.sprinkles && i < 2400; i++) {
    const x = 46 * (i * .7548776662 % 1 - .5), y = 46 * (i * .5698402909 % 1 - .5);
    if (!inside(zone, x * k, y * k) || taken(x, y, room)) continue;
    const p = on.at(x, y), n = on.normal(x, y);
    if (n.z < .4 || sites.some(q => hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < space * k)) continue;
    const g = piece ? piece.clone() : kind === "Sprinkles" ? sprinkle([-.95, 0, .22], [.95, 0, .22], .66)
      : new THREE.SphereGeometry(kind === "Pearls" ? .92 : .8, 16, 12).rotateX(PI / 2).scale(1, 1, kind === "Pearls" ? 1 : .75).translate(0, 0, .2);
    const laid = on.place(g, x, y, badges ? .5 * sin(2.4 * i) : 2.4 * i);
    batches[kind === "Pearls" ? 0 : sites.length % 2].push(laid);
    sites.push(p);
  }
  const name = kind.toLowerCase();
  add("bits", kind, kind === "Pearls" ? c.cream : c.sprinkle, batches[0]);
  // The upper layer already wears the second colour.
  add("bits2", "More " + name, s.puffTop === "Layered" ? c.accent : c.extra, batches[1]);
}

/* ---------------- beside the shell ---------------- */

/** Wings or a rainbow, flat on the bed and joined to the outside of the shell. */
function beside(id: Puff, s: SculptOptions, c: Design["colors"], add: Add, bore: Paths, H: number, k: number) {
  // Stay out of the bore, with a wall to spare.
  const keep = offset(bore, .7);
  const slab = (shape: Paths, high: number) => {
    const free = subtract(transform(shape, (x, y) => [x * k, y * k]), keep);
    return extrude(free, high, 0, 1.1 * k);
  };
  const solids = (list: (Mesh | null)[]) => list.filter((g): g is Mesh => !!g);
  if (s.puffSide === "Wings") {
    const feather = (length: number, wide: number, a: number, y: number): Paths => {
      const x0 = id === "star" ? 13 : 15;
      return contour(Array.from({ length: 16 }, (_, i): XY => {
        const t = tau * i / 16, u = length * (1 + cos(t)) / 2, v = wide * sin(t) * (.62 + .38 * (1 + cos(t)) / 2);
        return [x0 + u * cos(a) - v * sin(a), y + u * sin(a) + v * cos(a)];
      }));
    };
    const y = id === "star" ? 1.5 : 4;
    const plumes: [Paths, number][] = [[feather(23, 4.4, .5, y), .46], [feather(19.5, 4, .12, y - 2.5), .38], [feather(15.5, 3.6, -.24, y - 5), .3]];
    add("side", "Wings", c.cream, solids(sides.flatMap(m => plumes.map(([p, h]) => slab(m > 0 ? p : transform(p, (u, v) => [-u, v]).map(q => q.reverse()), h * H)))), "shell");
  }
  if (s.puffSide === "Rainbow") {
    const [cx, cy, from, to] = id === "star" ? [17, 0, 2.75, .1] : [18, 0, 2.75, .1];
    [c.accent, c.sprinkle, c.leaf].forEach((color, i) => {
      const r = 19.4 - 4.1 * i, w = 2.12, a1 = to - .1 * i, steps = 40;
      const arc = (q: number) => Array.from({ length: steps + 1 }, (_, j): XY => { const a = lerp(from, a1, j / steps); return [cx + q * cos(a), cy + q * sin(a)]; });
      const band = union(fromPoints([[...arc(r + w), ...arc(r - w).reverse()]]), circle(cx + r * cos(a1), cy + r * sin(a1), w, 48));
      add("side" + (i || ""), ["Outer", "Middle", "Inner"][i] + " rainbow stripe", color, solids([slab(band, H * (.52 - .07 * i))]), "shell");
    });
  }
}

/* ---------------- assembly ---------------- */

export function sculptPuff(id: Puff, plate: Paths, top: number, H: number, wall: number, d: Design) {
  const { sculpt: s, colors: c } = d, parts: Part[] = [];
  const add: Add = (key, name, color, pieces, stage = "lid") => {
    if (pieces.length) parts.push({ key: "sculpt-" + key, name, color, geo: mergeSimple(pieces).translate(dx, dy, 0), stage, print: true });
  };
  // The build may have moved the outline, so work around the middle of the template.
  const b = bounds(plate)!, own = bounds(puffOutline(id, s.puffShape))!;
  const k = b.w / own.w, dx = b.cx - own.cx * k, dy = b.cy - own.cy * k;
  const lid = transform(plate, (x, y) => [x - dx, y - dy]);
  const z = top - .3, rise = 8.2 * k * s.puffHeight / 100;
  const y0 = id === "star" ? .4 : -.6, f = s.faceSize / 100, bare = s.face === "None";
  // Smooth ground under the features, in units of the mean radius of the outline.
  const mean = id === "star" ? 17.6 : 18.4;
  const face = (x: number, y: number) => bare ? 0 : 1 - smoothstep(hypot(x * mean / (13.4 * f), (y * mean - y0 + .8 * f) / (6.2 * f)), .82, 1.2);

  const domes: Mesh[] = [];
  if (s.puffTop === "Layered") {
    // A thin plate carries a smaller cushion in the second colour.
    const plate = rings(id, "Soft", face).map((ring): Ring => ({ ...ring, height: (x, y) => .56 * min(1, 1.32 * ring.height(x, y)) }));
    const upper = transform(lid, (x, y) => [x * .7, y * .7]);
    domes.push(dome(lid, z, rise, plate), dome(upper, z + .28 * rise, .78 * rise, rings(id, "Soft", face)));
    add("crown", "Lower layer", c.lid, [domes[0]]);
    add("layer", "Upper layer", c.extra, [domes[1]]);
  } else {
    domes.push(dome(lid, z, rise, rings(id, s.puffTop, face, s.puffEdge !== "None"), s.puffTop === "Gem" ? id === "star" ? 10 : 12 : 0));
    add("crown", "Sculpted top", c.lid, domes);
  }

  const on = surface(domes, top, k, lid, H + d.fit.travel);
  expression(s.face, c, add, on, y0, f);
  edging(s.puffEdge, lid, c.trim, add, on, k);
  const worn = wear(id, s.puffCharm, c, add, on);
  confetti(s, c, add, on, lid, k, (x, y, room) =>
    (!bare && hypot(x / (12 * f + room), (y - y0 + .8 * f) / (4.8 * f + room)) < 1) || (!!worn && hypot(x - worn.x, y - worn.y) < worn.room + room));
  // The bore follows the outside of the shell, which rounds the inner corners.
  beside(id, s, c, add, offset(offset(lid, d.fit.skirtGap + wall), -wall), H, k);
  return parts;
}
