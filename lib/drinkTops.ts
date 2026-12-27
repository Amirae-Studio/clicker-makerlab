import * as THREE from "three";
import type { Design } from "./types";
import type { GARDEN_ART, NIGHT_TOPS } from "./drinks";
import { circle, extrude, subtract } from "./geom";
import { bead, contour, cord, loft, mould, ovalSection, tau, turned, type XY, type XYZ } from "./sculptPrimitives";

type Mesh = THREE.BufferGeometry;
export type Paint = (key: string, name: string, color: string, ...pieces: Mesh[]) => void;
type Colours = Design["colors"];
const { PI, sin, cos, sqrt } = Math;
const dot = (x: number, y: number, z: number, r: number) => bead([x, y, z], [r, r, r]);

// Cross-sections of the tallest piece in the supplied marshmello.stl.
// Keep the off-centre crown but round off the cut underside for placement
// on curved foam. Width, depth and drift are measured in millimetres.
const sections = [
  [4.52, 4.21, -.56], [4.78, 4.26, -.3], [4.86, 4.28, -.12], [4.9, 4.27, .17],
  [4.67, 4.25, .41], [4.49, 4.19, .54], [4.14, 4.09, .54], [3.59, 3.95, .38],
  [2.77, 3.64, .26], [2.08, 3.09, -.13], [0, 0, -.5],
];
export function mallow(width: number) {
  return loft(26, 32, (t, a) => {
    const u = Math.max(0, (t - .16) / .84), i = Math.min(9, Math.floor(u * 10));
    const at = (j: number) => THREE.MathUtils.lerp(sections[i][j], sections[i + 1][j], u * 10 - i);
    const k = width / 10, r = sqrt(1 - Math.max(0, 1 - t / .16) ** 2) * (cos(a) ** 4 + sin(a) ** 4) ** -.25;
    return [k * (r * at(0) * cos(a) + at(2)), k * r * at(1) * sin(a), k * 8.1 * (t - .4)];
  });
}

// Plump points with rounded valleys, in the plane of the cup opening.
export function starPuff(size: number, depth: number, points = 5) {
  return loft(24, points * 18, (t, a) => {
    const v = 2 * t - 1;
    const lobes = (.5 + .5 * cos(points * (a - PI / 2))) ** 1.75;
    const r = size * (1 - v * v) ** .4 * (.63 + .37 * lobes);
    return [r * cos(a), r * sin(a), depth * v];
  });
}

function smile(y: number, z: number, r: number) {
  return cord([[-r, y, z], [0, y - r * .52, z], [r, y, z]], .36);
}

export function garden(art: typeof GARDEN_ART[number], c: Colours, paint: Paint) {
  const ink = c.detail, milk = c.cream, gold = c.sprinkle;
  if (art === "Daisy") {
    const petals = Array.from({ length: 10 }, (_, i) => {
      const a = tau * i / 10, l = i % 2 ? 5.75 : 6.18;
      return bead([9.1, 0, .45], [l, 3.13, 3.25], -.08).rotateZ(a);
    });
    paint("petals", "Foam petals", milk, ...petals);
    paint("sun", "Sun centre", gold, bead([0, 0, 2.16], [6.74, 6.74, 3.96]));
    paint("smile", "Sunny smile", ink, dot(-2.65, -.6, 5.79, .71), dot(2.65, -.6, 5.79, .71),
      cord([[-1.57, -2.32, 5.78], [0, -3.08, 5.7], [1.57, -2.32, 5.78]], .4));
    return;
  }
  if (art === "Lotus") {
    const petals: Mesh[] = [];
    for (const [n, r, h, tilt] of [[10, 8.88, 1.17, .25], [7, 5.87, 3.29, .72]]) {
      for (let i = 0; i < n; i++) {
        const petal = loft(24, 28, (t, a) => {
          const w = sin(PI * t) ** .71;
          return [3.28 * w * cos(a), 2.23 * w * sin(a), 11.25 * (t - .5)];
        });
        petals.push(petal.rotateY(PI / 2 - tilt).translate(r, 0, h).rotateZ(tau * (i + .5) / n));
      }
    }
    paint("lotus", "Lotus petals", milk, ...petals);
    paint("heart", "Pollen", gold, bead([0, 0, 2.17], [4.84, 4.84, 4.75]),
      ...Array.from({ length: 7 }, (_, i) => dot(3.3 * cos(i * tau / 7), 3.3 * sin(i * tau / 7), 5.6, 1.26)));
    return;
  }
  if (art === "Fern") {
    const leaves: Mesh[] = [], drops: Mesh[] = [];
    for (let i = 0; i < 5; i++) {
      const y = -9.5 + i * 4.04, x = 1.7 * sin(y * .23);
      for (const side of [-1, 1]) {
        const a = side * (.57 + .09 * i), length = 6.21 - .55 * i;
        leaves.push(bead([0, 0, .08], [length, 1.81, 1.21]).rotateZ(a)
          .translate(x + side * length * cos(a), y + side * length * sin(a), 0));
        if (i === 1 || i === 3) drops.push(dot(side * (i === 1 ? 13.54 : 11.72), y + 1, .08, 1.16));
      }
    }
    paint("fern", "Mint leaves", gold, ...leaves, bead([1.61, 11.64, .1], [1.64, 3.44, 1.35]));
    paint("stem", "Milk stem", milk, cord(Array.from({ length: 13 }, (_, i): XYZ => {
      const y = i * 2 - 13;
      return [1.7 * sin(y * .23), y, .16];
    }), .86), ...drops);
    return;
  }
  if (art === "Seedling") {
    paint("foam", "Milk pool", milk, bead([0, -1.8, 0], [10, 8.4, 1.5]));
    const leaves: Mesh[] = [], veins: Mesh[] = [];
    for (const side of [-1, 1]) {
      const length = side > 0 ? 15.6 : 13.7;
      const path = (t: number): XYZ => [side * length * .75 * t, -3.55 + length * .65 * t, .6 + 4.8 * t + 1.2 * sin(PI * t)];
      const leaf = loft(38, 44, (t, a) => {
        const [x, y, z] = path(t), w = sin(PI * t) ** .73;
        const off = 5.36 * cos(a) * w;
        return [x - .65 * off, y + side * .75 * off, z + 2.2 * w * sin(a)];
      });
      leaves.push(leaf);
      veins.push(cord(Array.from({ length: 9 }, (_, i): XYZ => {
        const t = .18 + .082 * i, [x, y, z] = path(t);
        return [x, y, z + 2.18 * sin(PI * t) ** .73];
      }), .43));
    }
    paint("sprout", "Seed leaves", gold, ...leaves);
    paint("veins", "Leaf veins", milk, ...veins);
    paint("dew", "Dew drops", gold, dot(-5, -6.4, 1, 1.6), dot(-1.9, -8, .96, .89));
    return;
  }
  if (art === "Honeybee") {
    const body = bead([1, -1, 2.55], [9.85, 6.9, 6.3]);
    const bands = [1.6, 6.25].map(x => mould(ovalSection(1, x, .042, 1.04), 72,
      (r, z) => [r * sqrt(1 - ((z - 1) / 9.85) ** 2), z])
      .scale(6.3, 6.9, 1).rotateY(PI / 2).translate(0, -1, 2.55));
    paint("bee", "Honeybee", gold, body);
    paint("bands", "Cocoa stripes", ink, ...bands);
    paint("wings", "Foam wings", milk, ...[-1, 1].map(sign =>
      bead([sign * 3.85, 6.1, 6.3], [3.7, 6.38, 2.28]).rotateZ(-sign * .24)));
    paint("eyes", "Bee smile", ink, dot(-6.4, -4.8, 4.89, .84), dot(-2.35, -6.55, 5.17, .84),
      cord([[-5.4, -6.1, 3.76], [-4.68, -6.63, 3.23], [-3.87, -6.98, 3.69]], .39));
    return;
  }

  // A sunrise over three nested ridgelines with a pour of milk for the river.
  paint("sun", "Sunrise", gold, bead([2.9, 4.2, .1], [6.4, 6.4, 2.22]));
  const rays = Array.from({ length: 7 }, (_, i) => {
    const a = .1 + i * .49;
    return bead([0, 0, 0], [1.45, .61, .76]).rotateZ(a).translate(2.9 + 8.47 * cos(a), 4.2 + 8.47 * sin(a), 0);
  });
  paint("rays", "Sunbeams", gold, ...rays);
  const river: XY[] = [[-13, 1], [-8, 4], [1, -.9], [7, .2], [13, -1.8], [8, -2.3], [1, -3.1], [-8, 1.45]];
  const ripples = [extrude(contour(river), 1.62, -.32, .32)!];
  for (const [x, y, r] of [[-3, -5.2, 8.55], [1.7, -8.5, 7.7], [-.7, -11.65, 4.82]]) {
    ripples.push(bead([x, y, .02], [r, 1.03, 1.14]));
  }
  paint("hills", "Milk hills", milk, ...ripples);
}

// The motifs stand on the drink, or sink into a shorter mound of cream.
// Their feet stay inside the bore even with a full ring of marshmallows.
export function night(top: typeof NIGHT_TOPS[number], c: Colours, paint: Paint, whip: boolean) {
  const ink = c.detail, milk = c.cream, gold = c.sprinkle;
  const lift = whip ? 4.45 : 0;
  const place: Paint = (key, name, colour, ...pieces) =>
    paint(key, name, colour, ...pieces.map(g => g.translate(0, 0, lift)));
  if (top === "Planet") {
    place("planet", "Berry planet", gold, bead([0, 0, 5.36], [9.41, 9.41, 9.41]));
    const belt = mould(ovalSection(11.47, 0, 3.08, 1.12), 120).rotateX(.18).rotateY(-.38).translate(0, 0, 5.62);
    place("rings", "Sugar rings", milk, belt, dot(-4.5, -4.61, 12.16, 1.41), dot(-1.18, -5.63, 12.72, .86));
    return;
  }
  if (top === "Galaxy") {
    const arms: Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const arm = loft(64, 18, (t, a) => {
        const q = 2.83 * t + tau * i / 3, r = 3.36 + 11.46 * t;
        const w = sin(PI * t) ** .48 * (3.23 - t * 2.22);
        return [(r - w * cos(a)) * cos(q), (r - w * cos(a)) * sin(q), w * sin(a)];
      });
      arms.push(arm);
    }
    place("spiral", "Milky Way", milk, ...arms);
    const twinkles = [starPuff(7.18, 3.6, 4).rotateZ(.22).translate(0, 0, 1.74)];
    for (let i = 0; i < 3; i++) {
      const a = tau * i / 3 + 1.55;
      twinkles.push(starPuff(2.98, 1.3, 4).translate(11 * cos(a), 11 * sin(a), .22));
    }
    place("twinkles", "Golden stars", gold, ...twinkles);
    return;
  }
  if (top === "Moon") {
    const disk = subtract(circle(-1, 0, 10.42, 112), circle(4.78, 2.8, 8.74, 96));
    const pose = (g: Mesh) => g.rotateX(.98).translate(0, 1.14, 8.38);
    place("moon", "Custard moon", gold, pose(extrude(disk, 5, -2.5, 1.04)!));
    const lash = cord([[-8.7, 1.8, 2.52], [-7.45, .78, 2.52], [-6.1, .76, 2.52], [-4.95, 1.72, 2.52]], .46);
    place("lashes", "Sleepy eye", ink, pose(lash), pose(cord([[-8.02, 1.03, 2.48], [-8.9, .18, 2.48]], .37)));
    place("moon-star", "North star", gold, starPuff(5.55, 2.37).rotateX(.78).rotateY(.2).translate(5.24, 1.3, 8.98));
    place("cloud", "Cloud bank", milk,
      bead([-8.8, -4.1, .65], [5.34, 5.08, 4.11]), bead([-2.51, -6.23, .78], [5.43, 5.31, 5.48]),
      bead([4.56, -5.68, .38], [4.34, 4.11, 3.86]), bead([9.23, -1.64, .71], [4.94, 5.11, 5.12]),
      bead([6.15, 4.5, 1.1], [5.36, 5.72, 6.52]));
    return;
  }
  if (top === "Star") {
    const pose = (g: Mesh) => g.rotateX(.48).rotateY(-.18).translate(0, 0, 4.78);
    place("pillow", "Milk pillow", milk, bead([0, 0, .15], [13.5, 11.91, 3.9]));
    place("star", "Star puff", gold, pose(starPuff(13.7, 5.33)));
    place("smile", "Star smile", ink, ...[dot(-3, .72, 5.12, .81), dot(3, .72, 5.12, .81), smile(-1.04, 5.29, 1.55)].map(pose));
    return;
  }
  if (top === "UFO") {
    const tilt = (g: Mesh) => g.rotateY(-.19).translate(0, 0, 4.63);
    place("beam", "Tractor beam", milk, turned([[0, -1], [8.5, -1], [6, 5], [0, 5]], 80));
    place("ship", "Flying saucer", gold, tilt(bead([0, 0, 0], [13.2, 13.2, 3.71])));
    place("dome", "Foam cockpit", milk, tilt(bead([0, 0, 3], [7.48, 7.48, 7.22])));
    place("portholes", "Landing lights", milk, ...Array.from({ length: 12 }, (_, i) =>
      tilt(dot(11.6 * cos(i * tau / 12), 11.6 * sin(i * tau / 12), 1.61, 1.02))));
    place("pilot", "Pilot eyes", ink, ...[-1, 1].map(sign => tilt(bead([sign * 2.64, -5.89, 6.42], [.86, .89, 1.34]))));
    return;
  }
  for (const side of [-1, 1]) {
    const k = side > 0 ? .7 : 1;
    const pose = (g: Mesh) => g.scale(k, k, k)
      .rotateY(.17 * side).translate(side * 5, -side * 2, 0);
    const id = side > 0 ? "-mini" : "";
    place("stem" + id, "Meringue stalk" + id, milk, pose(bead([0, 0, 3.1], [4.36, 4.36, 7.25])));
    place("cap" + id, "Mushroom cap" + id, gold, pose(bead([0, 0, 9.4], [8.1, 8.1, 6.21])));
    place("spots" + id, "Sugar spots" + id, milk, pose(dot(0, 0, 15.4, 1.65)),
      ...Array.from({ length: 6 }, (_, i) => pose(dot(5.92 * cos(i * tau / 6), 5.92 * sin(i * tau / 6), 13.45, 1.29))));
  }
}
