import * as THREE from "three";
import type { Part } from "./build";
import { mergeSimple } from "./geom";
import { bead, loft, mould, ovalSection, tau, turned } from "./sculptPrimitives";
import type { Flower } from "./starters";
import type { Design } from "./types";

const { sin, cos, PI, sqrt } = Math;
const smooth = THREE.MathUtils.smoothstep;
const round = (t: number) => sqrt(4 * t * (1 - t));

export function vaseProfile(rose: boolean, z: number, h: number, wall: number) {
  const u = z / h;
  const bulge = rose ? 2.5 : 1.25;
  return bulge - (bulge + Math.max(0, wall - 1.3)) * (1 - smooth(u, .035, .58))
    - (bulge + .55) * smooth(u, .58, .94);
}

// Two folded sheaths rise from the soil together and peel away from the stem.
// The ridge and the curled margins follow the blade all the way to the tip.
function tulipLeaves(height: number) {
  return [[-.13, 21.9, height + 15], [PI + .27, 22.6, height + 3]].map(([angle, reach, rise]) =>
    loft(44, 48, (t, a) => {
      const u = sin(a), w = round(t) * (1.8 - 1.53*t);
      const bend = 3.6 + (reach - 3.6) * (.78*t + .22*t**4);
      const fold = 1.5*cos(a) - 3.9*u*u + .65*Math.exp(-28*u*u);
      return [bend + w*fold, w*8.65*u, rise*t - 1.1];
    }).rotateZ(angle));
}

function roseLeaves(height: number) {
  const leaves: THREE.BufferGeometry[] = [];
  for (const [angle, base, rise] of [[-.18, .28, 9.6], [PI + .16, .44, 9.1]]) {
    // Short petiole with a flared, cupped blade on the end.
    const stalk = loft(24, 20, (t, a) =>
      [1 + 8*t, 1.68*round(t)*cos(a), 5.3*t + 1.83*round(t)*sin(a)]);
    const blade = loft(36, 44, (t, a) => {
      const u = cos(a), w = round(t)*(1.38 - .87*t);
      const vein = .69*Math.exp(-42*u*u);
      return [5.4 + 14.35*t, 5.8*w*u, 2.75 + (rise - 2.75)*t + 1.2*sin(PI*t)
        + w*(1.36*sin(a) + 1.85*u*u + vein)];
    }).rotateX(.48 * Math.cos(angle));
    for (const g of [blade, stalk]) leaves.push(g.rotateZ(angle).translate(0, 0, height*base));
  }
  // Five sepals cradle the rounded underside of the bud and recurve at the tips.
  for (let i = 0; i < 5; i++) {
    leaves.push(loft(26, 24, (t, a) => {
      const w = round(t)*(1.4 - .85*t);
      return [1 + 10.2*t, 4*w*cos(a), height - 2.3 - 2.4*t + 2.55*sin(PI*t) + w*(1.63*sin(a) - cos(a)**2)];
    }).rotateZ(tau*i/5 - PI/2));
  }
  return leaves;
}

function tulip(count: number, open: number) {
  const petals: THREE.BufferGeometry[] = [bead([0, 0, 11.5], [10.4, 10.4, 11.5])];
  for (let i = 0; i < count; i++) {
    // Each tepal is a thick sector of a cup. The angular span shrinks towards
    // the crown, leaving a rounded valley between each pair of lobes.
    petals.push(loft(52, 48, (t, a) => {
      const u = sin(a), v = round(t);
      const theta = tau*i/count - 1.44 + PI/count * 1.33 * v * u * (1.07 - .08*t);
      const cup = (sqrt(.16 + v*v) - .4) / .677;
      const r = 4 + 5.82*cup + 7.55*t + 3.65*v*cos(a) + (open - .15)*8*t*t;
      return [cos(theta)*r, sin(theta)*r, (29.68 - open*2)*t];
    }));
  }
  return petals;
}

function rose(count: number, open: number) {
  const petals: THREE.BufferGeometry[] = [bead([0, 0, 11.8], [13.15, 13.15, 11.8])];
  // Four concentric whorls. Broad outer petals narrow at the neck, then
  // turn back at their lips. One edge winds under the next petal all the
  // way down the bud. The smaller inner petals form a compact spiral.
  for (const [n, angle, radius, start, top] of [
    [count, -.62, 12.8, 0, 32], [4, .34, 9.8, 7, 33], [3, .91, 6.38, 12, 33.7], [3, .05, 3.13, 16, 33.3],
  ]) {
    for (let i = 0; i < n; i++) {
      const k = radius / 12.8;
      const height = top - start + .65*cos(4*i) - (open - .3)*5*k*k;
      petals.push(loft(46, 52, (t, a) => {
        const v = round(t), u = sin(a)*v;
        const theta = angle + tau*i/n + 1.18*t + (4.6/n)*u*(.92 + .38*t);
        const cup = sqrt(1 - Math.max(0, 1 - t/.39)**2);
        const roll = (.16 + .47*open)*k*smooth(t, .62, 1)**2;
        const r = radius*(.22 + .78*cup - .09*smooth(t,.4,.8) + roll - .16*u)
          + (1.02 + .72*k)*v*cos(a);
        return [r*cos(theta), r*sin(theta), start + height*t];
      }));
    }
  }
  return petals;
}

export function flowerParts(id: Flower, d: Design, lid: number, top: number, h: number, radius: number, wall: number) {
  const parts: Part[] = [], rosebud = id === "rose";
  const { sculpt: s, colors: c } = d;
  const add = (key: string, name: string, color: string, meshes: THREE.BufferGeometry[], stage: "lid" | "shell" = "lid") => {
    parts.push({ key: "sculpt-" + key, name, color, stage, print: true, geo: mergeSimple(meshes) });
  };
  if (s.pot === "Vase") {
    const width = Math.min(1, wall / 2.5);
    const rim = ovalSection(radius, h - (rosebud ? 2.22 : 1.13), width * (rosebud ? 2.05 : 1.25), rosebud ? 3.05 : 1.69, 32);
    for (const point of rim) point[0] = Math.max(point[0] - .25*width, radius - wall + .18);
    add("rim", "Rolled rim", c.trim, [mould(rim)], "shell");
  }

  const k = lid / 14.6;
  // Keep the overlap with the lid constant even when scaling the plant up.
  const soil = turned([[0, -.48/k], [lid - .05, -.48/k], [lid - .05, 3.32], [lid - .13, 3.6],
    [lid - .36, 3.78], [lid - .6, 3.82], [0, 3.82]]);
  add("soil", "Soil button", c.lid, [soil.scale(1, 1, k).translate(0, 0, top)]);
  const stem = (rosebud ? 32 : 30) * s.plantHeight/100;
  const neck = rosebud ? 5.5 : 3.9;
  const greens = rosebud ? roseLeaves(stem) : tulipLeaves(stem);
  greens.push(turned([[0, -.68], [5.25, -.68], [5.17, .55], [4.65, 4], [3.78, stem*.56],
    [3.73, stem - 6], [4.12, stem - 3], [neck, stem - .75], [neck, stem + 1.35], [0, stem + 1.35]], 72));
  const base = top + 3.82*k;
  add("foliage", "Stem and leaves", c.leaf, greens.map(g => g.scale(k,k,k).translate(0,0,base)));
  const size = k * s.flowerSize/100;
  const petals = (rosebud ? rose : tulip)(s.petalCount, s.bloom/100);
  if (!rosebud) {
    const stamens = Array.from({ length: 6 }, (_, i) =>
      bead([4.35, 0, 22.7], [1.34, 1.48, 2.78], .21).rotateZ(i*tau/6));
    stamens.push(bead([0, 0, 23], [2.45, 2.45, 3.55]));
    add("stamens", "Flower centre", c.cream, stamens.map(g => g.scale(size,size,size).translate(0,0,base + k*stem)));
  }
  add("crown", rosebud ? "Rose petals" : "Tulip petals", c.accent,
    petals.map(g => g.scale(size,size,size).translate(0,0,base + k*stem)));
  return parts;
}
