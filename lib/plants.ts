import * as THREE from "three";
import type { Part } from "./build";
import { mergeSimple } from "./geom";
import { flowerParts, vaseProfile } from "./flowers";
import { sculptCactus } from "./cactus";
import { bead, loft, tau, turned, type XY, type XYZ } from "./sculptPrimitives";
import type { Plant, SculptOptions } from "./starters";
import type { Design } from "./types";

const { sin, cos, PI, sqrt } = Math;
const smooth = THREE.MathUtils.smoothstep;

// Only the outer surface changes. The inner cylinder guides the soil disc.
export function potProfile(pot: SculptOptions["pot"], height: number, wall: number, radius: number, id: Plant) {
  const taper = Math.max(0, wall - 1.3);
  const columns = Math.round(tau * radius * 4 / (height - 2.8));
  return (x: number, y: number, z: number) => {
    const t = Math.min(1, z / height), a = Math.atan2(y, x);
    switch (pot) {
      case "Vase": return vaseProfile(id === "rose", z, height, wall);
      case "Classic": {
        const lip = smooth(z, height - 8, height - 5.8);
        return -taper * (1 - .71 * t) * (1 - lip) + 1.15 * lip
          - .23 * Math.exp(-((height - z - 3) ** 2) / .15);
      }
      case "Dimpled": {
        // Stagger four bands of round thumbprints. Size them to the pot
        // circumference and leave a smooth foot and lip.
        const pitch = (height - 2.8) / 4;
        const row = Math.floor((z - 1.4) / pitch);
        if (row < 0 || row >= 4) return 0;
        const col = a * columns / tau + .5 * (row % 2);
        const u = (col - Math.round(col)) * 2.08, v = ((z - 1.4) / pitch - row - .5) * 2.06;
        return -Math.min(1.35, taper) * Math.max(0, 1 - u*u - v*v) ** 1.35;
      }
      case "Fluted":
        return -.55 + smooth(z, 1.4, 3) * smooth(height - z, 1, 2.5) * (1.55 * (.5 + .5 * cos(24 * a)) ** .65 - .45);
      case "Bowl":
        return -taper * (1 - smooth(t, .07, .42)) + 2.45 * sin(PI * t) ** 1.4 - .7 * smooth(t, .8, 1);
      case "Faceted": {
        const angle = Math.atan2(sin(8 * a), cos(8 * a)) / 8;
        return -taper * (1 - .9 * t) + Math.min(20, Math.hypot(x, y)) * (1 / cos(angle) - 1);
      }
    }
  };
}

const around = (count: number, offset: number, make: (angle: number, i: number) => THREE.BufferGeometry) =>
  Array.from({ length: count }, (_, i) => make(offset + tau * i / count, i));

// Local X runs along the leaf. Curl the edges up into a shallow channel,
// with a raised midrib that disappears at both ends.
function blade(angle: number, length: number, width: number, thickness: number, rise: number, arch: number, pointed = true) {
  return loft(26, 24, (t, a) => {
    const radius = sqrt(4 * t * (1 - t)), across = cos(a);
    const spread = radius * (pointed ? 1.35 - t : .63 + .8 * t);
    const fold = .24 * across ** 2 + .11 * Math.exp(-55 * across ** 2);
    return [.35 + (length - .35) * t, width * spread * across,
      rise * t + arch * sin(PI * t) + thickness * radius * sin(a) + width * spread * fold];
  }).rotateZ(angle);
}

type Add = (key: string, name: string, color: string, shapes: THREE.BufferGeometry[]) => void;

function pricklyPear({ sculpt: s, colors: c }: Design, add: Add) {
  const body: THREE.BufferGeometry[] = [], dots: THREE.BufferGeometry[] = [];
  // Flat pads with alternating rows of raised, blunt areoles on both sides.
  const pad = (x: number, z: number, w: number, d: number, h: number, tilt: number) => {
    const place = (g: THREE.BufferGeometry) => g.rotateY(tilt).translate(x, 0, z);
    body.push(place(bead([0, 0, 0], [w, d, h])));
    for (let row = -2; row <= 2; row++) {
      for (const u of row % 2 ? [-.32, .32] : [-.61, 0, .61]) {
        const v = row * .32;
        for (const side of [-1, 1]) dots.push(place(pearl([u * w, side * d * sqrt(1 - u*u - v*v), v * h], .73)));
      }
    }
  };
  pad(0, 9.6, 8.9, 6, 10.4, -.09);
  pad(6.3, 22.6, 5.35, 4.25, 8, .48);
  if (s.shoots >= 2) pad(-8.7, 17.6, 5, 3.9, 6.9, -.68);
  if (s.shoots >= 3) pad(-3.6, 25.3, 4.4, 3.8, 7.35, -.18);
  const blossom: XYZ = [9.6, 0, 29.2];
  add("crown", "Cactus pads", c.leaf, body);
  if (s.dots) add("dots", "Spine dots", c.cream, dots);
  if (s.flowering) {
    const petals = around(8, .22, a => blade(a, 7.4, 2.1, 1.15, 2.8, -.5, false).translate(...blossom));
    petals.push(...around(5, .54, a => blade(a, 4.9, 1.7, 1, 3.55, -.8, false).translate(...blossom)));
    add("blossom", "Cactus flower", c.accent, petals);
    add("pollen", "Flower centre", c.cream, [bead([blossom[0], 0, blossom[2] + 2], [2, 2, 1.9])]);
  }
}

function bamboo(s: SculptOptions, c: Design["colors"], add: Add) {
  const stalks: THREE.BufferGeometry[] = [], leaves: THREE.BufferGeometry[] = [];
  for (const [x, y, h, side] of [[0, 2, 35, -1], [7.4, -2, 25, 1], [-7.4, -2, 20, -1]].slice(0, s.shoots)) {
    const section: XY[] = [[0, -.5], [3.7, -.5]];
    for (let z = h - 27; z < h; z += 10) {
      if (z < 2) continue;
      section.push([3.55, z - 1.2], [4, z - .65], [4.1, z], [4, z + .5], [3.55, z + .8]);
    }
    section.push([3.65, h - 1.3], [3.6, h - .7], [3.3, h - .2], [2.85, h], [2.5, h], [2, h - .55], [0, h - .55]);
    stalks.push(turned(section, 64).translate(x, y, 0));
    if (h === 35) {
      leaves.push(blade(.6, 15, 3.2, 1.25, 9, 2.4).translate(x, y, h - 13));
      leaves.push(blade(.15, 10, 2.8, 1.25, 13, .8).translate(x, y, h - 13));
    }
    const dir = side > 0 ? .15 : PI + .18;
    for (const [a, reach, rise] of [[dir, 14, 6], [dir - side * .85, 12, 12.5], [dir + side * .8, 12, 9]]) {
      leaves.push(blade(a, reach, 3, 1.24, rise, 2.65).translate(x, y, h - 7));
    }
  }
  add("crown", "Jointed bamboo", c.accent, stalks);
  add("foliage", "Bamboo leaves", c.leaf, leaves);
}

function rosette(s: SculptOptions, c: Design["colors"], add: Add, clearance: number) {
  // The lowest outer leaf crosses the rim about 6 mm above the soil.
  // Lift the rings on short plants so the tips clear a full press.
  const lift = Math.max(0, clearance - 5.75);
  const outer = [bead([0, 0, 5], [9, 9, 5.7])], inner: THREE.BufferGeometry[] = [];
  for (const [n, offset, length, width, rise, z] of [
    [9, .12, 18.4, 5.2, 10, 1], [8, .52, 15, 4.9, 13.4, 3],
    [6, .24, 10.2, 4, 14, 5], [4, .92, 6, 3, 13, 7], [3, .31, 2.8, 2, 12, 9],
  ]) {
    const ring = around(n, offset, a =>
      blade(a, length, width, width * .56, rise, -1.75, s.pointed).translate(0, 0, z + lift));
    (n > 6 ? outer : inner).push(...ring);
  }
  add("crown", "Outer leaves", c.leaf, outer);
  add("heart", "Young leaves", c.accent, inner);
}

function pearl(at: XYZ, r: number) {
  return new THREE.SphereGeometry(r, 14, 10).translate(...at);
}

export function sculptPlant(id: Plant, radius: number, top: number, design: Design, shellH: number, shellRadius: number, wall: number) {
  const { sculpt: s, colors: c } = design, parts: Part[] = [];
  // Work in a 15 mm radius planting area. Keep all roots above the MX
  // recess even when the user scales the plant up to the largest pot.
  const k = radius / 15;
  const add: Add = (key, name, color, shapes) => {
    const geo = mergeSimple(shapes);
    const height = k * (key === "pebbles" ? 1 : s.plantHeight / 100);
    geo.scale(k, k, height);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i);
      p.setZ(i, top + (z < 0 ? z / (1 - z / .8) : z));
    }
    parts.push({ key: "sculpt-" + key, name, color, geo, stage: "lid", print: true });
  };
  if (s.pebbles) {
    const stones = around(28, .3, (a, i) => {
      const r = 10.45 + 2.1 * sin(i * 8.7);
      return new THREE.SphereGeometry(1, 16, 10).scale(1.53 + .46 * sin(i * 4.2), 1.34 + .42 * cos(i * 4), 1.05 + .32 * sin(i * 3.6))
        .rotateZ(a * 3).translate(r * cos(a), r * sin(a), id === "rose" || id === "tulip" ? 3.86 : .08);
    });
    add("pebbles", "Pebbles", c.lid, stones);
  }
  switch (id) {
    case "tulip": case "rose": parts.push(...flowerParts(id, design, radius, top, shellH, shellRadius, wall)); break;
    case "pricklypear": pricklyPear(design, add); break;
    case "cactus": sculptCactus(design, add); break;
    case "bamboo": bamboo(s, c, add); break;
    case "echeveria": rosette(s, c, add, (design.fit.travel + .9) / (k * s.plantHeight / 100)); break;
  }
  return parts;
}
