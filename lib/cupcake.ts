import * as THREE from "three";
import type { Part } from "./build";
import type { Design } from "./types";
import type { SculptOptions } from "./starters";
import { extrude, mergeSimple, roundRect } from "./geom";
import { bead, contour, cord, loft, sprinkle, tau, turned, type XY } from "./sculptPrimitives";

type Mesh = THREE.BufferGeometry;
type Add = (key: string, name: string, color: string, ...pieces: Mesh[]) => void;
const { cos, sin, PI } = Math;
const { smoothstep } = THREE.MathUtils;

// The pleats stop short of the cylindrical bore, including at the narrow foot.
// The lower section also tapers inside and out below the moving button.
export function cupcakeWall(h: number, wall: number, wrapper: SculptOptions["wrapper"]) {
  return (x: number, y: number, z: number) => {
    const a = Math.atan2(y, x), t = z / h;
    const fold = wrapper === "Pleated" ? Math.acos(.975 * cos(30 * a)) / PI
      : wrapper === "Petal" ? (.5 + .5 * cos(10 * a)) ** 2
      : wrapper === "Smooth" ? 0 : .5 + .5 * cos(20 * a);
    return -Math.max(0, wall - 1.3) * (.44 * (1 - t) + (.54 + .18 * t) * fold);
  };
}

// A closed sector of piped icing. A twist uses two half-turns with matching
// radial faces, so the two filaments meet all the way to the centre line.
function piping(s: SculptOptions, rise: number) {
  const rows = 112, sides = 144;
  const point = (i: number, j: number) => {
    const t = i / rows, q = tau * (j % sides) / sides;
    const swirl = s.frosting === "Swirl", cloud = s.frosting === "Cloud";
    const a = q + (swirl ? 1.31 * tau : cloud ? 2.9 : 1.8) * t - 1.85;
    const groove = swirl ? .22 * (.5 + .5 * cos(2 * q)) ** 2.4
      : cloud ? .19 * (.5 + .5 * cos(6 * PI * t + .48 * sin(3 * a) + .7)) ** 2
      : .24 * (.5 + .5 * cos(8 * q)) ** 1.5;
    const shoulder = 1 - .13 * (1 - smoothstep(t, 0, .17));
    const r = 18.6 * shoulder * (1 - groove) * (1 - .15 * t) * (1 - t ** 1.82) ** (cloud ? .46 : .58);
    return new THREE.Vector3(r * cos(a), r * sin(a), 2.1 + rise * t);
  };

  function sector(start: number, width: number) {
    const xyz: number[] = [], faces: number[] = [];
    const split = width < sides, stride = width + Number(split);
    const axis = (i: number) => rows * stride + i;
    const at = (i: number, j: number) => i === rows ? axis(rows) : i * stride + j % stride;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < stride; j++) {
        xyz.push(...point(i, start + j).toArray());
        if (j === width) continue;
        const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j + 1), d = at(i + 1, j);
        faces.push(a, b, c);
        if (i + 1 < rows) faces.push(a, c, d);
        if (!i) faces.push(b, a, axis(0));
      }
      if (split) {
        const a = axis(i), b = axis(i + 1), l = at(i, 0), r = at(i, width);
        faces.push(a, l, b, r, a, b);
        if (i + 1 < rows) faces.push(l, at(i + 1, 0), b, at(i + 1, width), r, b);
      }
    }
    for (let i = 0; i <= rows; i++) xyz.push(0, 0, 2.1 + rise * i / rows);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
    g.setIndex(faces);
    g.computeVertexNormals();
    // The sharp internal cut should not shade the outside of the ribbon.
    if (split) for (let i = 0; i < rows; i++) for (const j of [0, width]) {
      g.attributes.normal.setXYZ(at(i, j), ...normal(i, start + j).toArray());
    }
    return g;
  }

  function normal(i: number, j: number) {
    const around = point(i, j + 1).sub(point(i, j - 1));
    const up = point(i + 1, j).sub(point(Math.max(0, i - 1), j));
    return around.cross(up).normalize();
  }
  return { first: sector(0, s.twoTone ? sides / 2 : sides), second: s.twoTone ? sector(sides / 2, sides / 2) : null,
    point, normal, rows, sides };
}

export function sculptCupcake(radius: number, top: number, { sculpt: s, colors: c }: Design) {
  const parts: Part[] = [], k = radius / 19.3;
  const add: Add = (key, name, color, ...pieces) => {
    if (pieces.length) parts.push({ key: "sculpt-" + key, name, color, stage: "lid", print: true,
      geo: mergeSimple(pieces).scale(k, k, k).translate(0, 0, top) });
  };
  // The cake shoulder rounds over into the frosting, leaving a visible
  // ring of sponge. The whole button fits inside the wrapper at full travel.
  add("crown", "Cake", c.lid, turned([[0, -.35], [19.24, -.35], ...Array.from({ length: 46 }, (_, i): XY => {
    const a = i * PI / 90;
    return [19.24 - 4.7 * (1 - cos(a)), .58 + 2.95 * sin(a)];
  }), [0, 3.53]], 160));

  const rise = 18.5 * s.icingHeight / 100, icing = piping(s, rise);
  add("icing", "Frosting", c.cream, icing.first);
  if (icing.second) add("ribbon", "Second frosting", c.extra, icing.second);
  if (s.cakeExtra !== "None") scatter(s, c, add, icing);
  decorate(s.cakeTopper, c, add, 2.1 + rise);
  return parts;
}

// Sample actual vertices on the piped surface. This keeps the decorations
// embedded even on the overhanging folds, and stable through colour edits.
function scatter(s: SculptOptions, c: Design["colors"], add: Add, icing: ReturnType<typeof piping>) {
  const { rows, sides, point, normal } = icing;
  const sites: THREE.Vector3[] = [], batches: Mesh[][] = [[], []];
  const star = s.cakeExtra === "Stars", chips = s.cakeExtra === "Choc chips";
  const space = star ? 4.3 : chips ? 3.6 : s.cakeExtra === "Pearls" ? 2.4 : 3.5;
  const room = s.cakeTopper === "None" ? 2 : s.cakeTopper === "Cookie" || s.cakeTopper === "Blueberries" ? 9.8 : 7.5;
  const sugarStar = star ? extrude(contour(Array.from({ length: 10 }, (_, j): XY => {
    const a = j * PI / 5, r = j % 2 ? 1.12 : 2.06;
    return [r * cos(a), r * sin(a)];
  })), 1.6, -.55, .22) : null;
  for (let i = 1; sites.length < s.sprinkles && i < 1800; i++) {
    const row = Math.floor((.17 + .78 * (i * .75487766 % 1)) * rows), col = Math.floor((i * .56984029 % 1) * sides);
    const p = point(row, col), n = normal(row, col);
    if (n.z < .22 || Math.hypot(p.x, p.y) < room || Math.hypot(p.x, p.y) + space / 2 > 19.1 || sites.some(v => v.distanceTo(p) < space)) continue;
    const align = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    const turn = 2.4 * i;
    const place = (g: Mesh) => g.rotateZ(turn).applyQuaternion(align).translate(...p.toArray());
    if (sugarStar) {
      batches[0].push(place(sugarStar.clone()));
    } else if (chips) {
      batches[0].push(place(turned([[0, -.65], [1.12, -.65], [1.54, .02], [1.48, .58], [1.24, .95],
        [.8, 1.3], [.32, 1.96], [0, 2.05]], 24)));
    } else if (s.cakeExtra === "Pearls") {
      batches[sites.length % 2].push(place(new THREE.SphereGeometry(1, 16, 12).translate(0, 0, .34)));
    } else {
      batches[sites.length % 2].push(place(sprinkle([-1, 0, .28], [1, 0, .28], .76)));
    }
    sites.push(p);
  }
  add("sugar", s.cakeExtra, star ? c.sprinkle : chips ? c.trim : c.detail, ...batches[0]);
  add("sugar2", "More " + s.cakeExtra.toLowerCase(), c.sprinkle, ...batches[1]);
}

function decorate(kind: SculptOptions["cakeTopper"], c: Design["colors"], add: Add, z: number) {
  const leaves = () => add("leaves", "Mint leaves", c.leaf, ...[-1, 1].map(side => {
    // Two folded blades with a centre vein and notched edges.
    const length = side < 0 ? 13 : 11;
    return loft(44, 24, (t, a) => {
      const w = Math.sqrt(t * (1 - t)) * (1 - .065 * cos(t * 10 * PI));
      const x = 7.6 * w * cos(a), y = w * (2.7 * sin(a) - 1.5 * Math.abs(cos(a)));
      return [x, y, t * length];
    }).rotateY(side * .79).rotateX(-.28).translate(side * 1.6, 1.6, z - .9);
  }));
  switch (kind) {
    case "Cherry": {
      const center = z + 1.65;
      add("fruit", "Cherry", c.accent, loft(36, 56, (t, a) => {
        const v = 2 * t - 1, r = 6 * Math.sqrt(1 - v * v) * (1 + .08 * v);
        return [r * cos(a), r * sin(a), center + 5.7 * v - 1.65 * t ** 18];
      }));
      add("stalk", "Cherry stem", c.leaf, cord([[0, 0, center + 3], [.2, .4, center + 6], [1.4, .7, center + 9], [4, 1, center + 11.4]], .84));
      break;
    }
    case "Raspberry": {
      const beads: Mesh[] = [bead([0, 0, z + 1.4], [4.85, 4.85, 5.1])];
      [10, 9, 7, 4, 1].forEach((count, i) => {
        const r = [4.4, 4.65, 3.9, 2.4, 0][i];
        for (let j = 0; j < count; j++) {
          const a = j * tau / count + .43 * i;
          beads.push(bead([r * cos(a), r * sin(a), z + [-1, 1.7, 4.15, 5.9, 6.8][i]], [1.92, 1.92, 2.04]));
        }
      });
      add("fruit", "Raspberry", c.accent, ...beads);
      leaves();
      break;
    }
    case "Blueberries": {
      const berries: Mesh[] = [];
      for (const [x, y, h, tilt] of [[-4, 1.2, 2, -.4], [3.8, 1.8, 2.6, .42], [.4, -4.1, .5, .12]]) {
        berries.push(loft(32, 48, (t, a) => {
          const v = 2 * t - 1, r = 4.35 * Math.sqrt(1 - v * v);
          const blossom = Math.exp(-(((r - 1.6) / .7) ** 2)) * (.8 + .34 * cos(5 * a));
          return [r * cos(a), r * sin(a), 4 * v + t ** 4 * blossom - 1.4 * t ** 32];
        }).rotateY(tilt).rotateX(.45).translate(x, y, z + h - 1.4));
      }
      add("fruit", "Blueberries", c.accent, ...berries);
      leaves();
      break;
    }
    case "Strawberry": {
      const tilt = (g: Mesh) => g.rotateY(.81).rotateX(-.82).translate(0, 0, z + 1.7);
      const radius = (v: number) => 5.85 * Math.sqrt(1 - v * v) * (1 + .32 * v);
      add("fruit", "Strawberry", c.accent, tilt(loft(36, 56, (t, a) => {
        const v = 2 * t - 1, r = radius(v);
        return [r * cos(a), r * sin(a), 7 * v];
      })));
      const seeds: Mesh[] = [];
      [7, 10, 12, 11].forEach((count, i) => {
        const v = -.66 + .39 * i;
        for (let j = 0; j < count; j++) {
          const a = tau * j / count + .29 * i, r = radius(v);
          seeds.push(tilt(new THREE.SphereGeometry(1, 12, 8).scale(.43, .43, .72).translate(r * cos(a), r * sin(a), 7 * v)));
        }
      });
      add("seeds", "Strawberry seeds", c.sprinkle, ...seeds);
      add("leaves", "Strawberry leaves", c.leaf, ...Array.from({ length: 6 }, (_, i) =>
        tilt(bead([2.85, 0, 5.7], [3.65, 1.6, 1], .35).rotateZ(i * tau / 6))));
      break;
    }
    case "Cookie": {
      const tilt = (g: Mesh) => g.rotateX(.9).rotateY(-.32).translate(0, 0, z + 1.55);
      add("cookie", "Cookie", c.wafer, tilt(turned([[0, -2.4], [6.5, -2.4], [7.6, -2.1], [8.3, -1.35],
        [8.55, -.3], [8.45, .75], [7.9, 1.62], [7, 2.1], [4, 2.56], [0, 2.65]], 80)));
      const chips = [[-1, 5.9], [3.4, 4.3], [-4.65, 3.1], [-.3, 1.75], [5.8, -.4], [-5.3, -1.7], [1.55, -2.35], [-2, -5.4]];
      add("chips", "Cookie chocolate", c.trim, ...chips.map(([x, y], i) =>
        tilt(extrude(roundRect(0, 0, 2.35, 2.45, .48), 1.6, -.8, .28)!.rotateZ(i * .72).translate(x, y, 2.74 - .014 * (x*x + y*y)))));
      break;
    }
    case "Heart": {
      const heart = contour([[0, 3.6], [-3.2, 5.4], [-6.4, 3.5], [-6.5, .2], [-4.1, -3.3], [0, -6.9],
        [4.1, -3.3], [6.5, .2], [6.4, 3.5], [3.2, 5.4]]);
      add("heart", "Candy heart", c.accent, extrude(heart, 4.6, -2.3, 1.25)!.rotateX(1.04).rotateY(-.21).translate(0, 0, z + 2.6));
      break;
    }
    case "Candy cane": {
      // Bend straight candy stripes around a common centre. Adjacent stripes
      // share flat ends so there are no overlapping end caps at the joins.
      const bands: Mesh[][] = [[], []], bend = 3.8, arc = PI * bend;
      const ends = [-4, -1, 2, 5, 8, 8 + arc / 4, 8 + arc / 2, 8 + 3 * arc / 4, 8 + arc, 10.6 + arc];
      for (let i = 1; i < ends.length; i++) {
        const first = ends[i - 1], last = ends[i];
        const section = Array.from({ length: 9 }, (_, j): XY => [1.68, first + (last - first) * j / 8]);
        const band = turned([[0, first], ...section, [0, last]], 32), p = band.attributes.position;
        for (let j = 0; j < p.count; j++) {
          const h = p.getZ(j) - 8, a = THREE.MathUtils.clamp(h / bend, 0, PI), r = bend - p.getX(j);
          p.setXYZ(j, bend - r * cos(a), p.getY(j), 8 + r * sin(a) + Math.min(0, h, arc - h));
        }
        band.computeVertexNormals();
        bands[i % 2].push(band);
      }
      bands[1].push(bead([2 * bend, 0, 5.4], [1.68, 1.68, 1.68]));
      const tilt = (g: Mesh) => g.rotateY(-.36).rotateX(-.15).translate(0, 0, z);
      add("cane", "Candy cane", c.accent, ...bands[1].map(tilt));
      add("stripes", "Candy stripes", c.sprinkle, ...bands[0].map(tilt));
    }
  }
}
