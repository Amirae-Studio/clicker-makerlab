import * as THREE from "three";
import { bar, bounds, circle, extrude, fromPoints, mergeSimple, offset, roundRect, solid, subtract, union, type Paths } from "./geom";
import { bead, contour, cord, pillow, tau, turned, mould, ovalSection, type XY, type XYZ } from "./sculptPrimitives";
import { lettering } from "./lettering";
import type { Part } from "./build";
import type { Design } from "./types";
import { collectibleOutline } from "./collectibles";
import { isCollectible, type SculptOptions } from "./starters";

type Character = "paw" | "egg" | "macaron" | "panic" | "cat" | "mushroom";
type Mesh = THREE.BufferGeometry;
type Add = (key: string, name: string, color: string, meshes: (Mesh | null)[], stage?: "shell" | "lid") => void;
const sides = [-1, 1];
const polar = (r: number, a: number): XY => [r * Math.cos(a), r * Math.sin(a)];
const radial = (radius: (a: number) => number, n = 160) => fromPoints([
  Array.from({ length: n }, (_, i) => polar(radius(i * tau / n), i * tau / n)),
]);
const ring = (outer: number, inner: number) => subtract(circle(0, 0, outer, 128), circle(0, 0, inner, 128));

function toes(animal: SculptOptions["animal"], R: number) {
  const angles = animal === "Bear" ? [-64, -32, 0, 32, 64] : animal === "Dog" ? [-51, -17, 17, 51] : [-60, -20, 20, 60];
  return angles.map(degrees => {
    const a = degrees * tau / 360;
    const radius = R * (1.22 + (animal === "Dog" ? .23 : .13) * Math.cos(a));
    return { a, x: radius * Math.sin(a), y: radius * Math.cos(a), size: (animal === "Bear" ? .34 : .4) * R };
  });
}

// Use the pad itself as the moving perimeter, even at the notches.
export function padOutline(style: SculptOptions["pad"]) {
  if (style === "Round") return circle(0, 0, 1, 160);
  return contour(style === "Heart"
    ? [[0, .6], [-.42, .88], [-.86, .75], [-1, .3], [-.82, -.21], [0, -.91], [.82, -.21], [1, .3], [.86, .75], [.42, .88]]
    : [[0, .86], [-.34, .74], [-.59, .44], [-.92, .2], [-1, -.22], [-.79, -.59], [-.52, -.7],
      [-.28, -.67], [0, -.78], [.28, -.67], [.52, -.7], [.79, -.59], [1, -.22], [.92, .2], [.59, .44], [.34, .74]]);
}

function eggRadius(style: SculptOptions["white"], a: number) {
  return style === "Round" ? 1.35 : style === "Flower" ? 1.4 + .15 * Math.sin(7 * a)
    : 1.39 + .125 * Math.sin(5 * a) + .072 * Math.cos(3 * a) + .045 * Math.sin(2 * a);
}

export function bodyOutline(d: Design, base: Paths): Paths {
  const s = d.sculpt, R = bounds(base)!.w / 2;
  if (isCollectible(d.starter)) return collectibleOutline(d.starter, R, base);
  const smoothJoin = (paths: Paths) => solid(offset(offset(union(base, paths), 2.8), -2.8));
  switch (d.starter) {
    case "paw": return smoothJoin([...circle(0, -.085 * R, 1.1 * R, 144),
      ...toes(s.animal, R).flatMap(t => circle(t.x, t.y, t.size * 1.09))]);
    case "egg": return s.pan ? circle(0, 0, R * 1.69, 160) : radial(a => R * eggRadius(s.white, a));
    case "panic":
      if (s.housing === "Square") return roundRect(0, 0, 2.48 * R, 2.48 * R, .33 * R);
      if (s.housing === "Hex") return offset(radial(() => R * 1.29, 6), R * .14);
      return circle(0, 0, R * 1.26, 160);
    case "cat": return roundRect(0, 0, 2.15 * R, 2.15 * R, .18 * R);
    case "mushroom": if (s.magnet && !d.charm.on) return smoothJoin(circle(0, R + 3, 7.5));
  }
  return base;
}

export function stemRelief(style: SculptOptions["stem"], t: number) {
  return style === "Chubby" ? 3.5 * Math.sin(Math.PI * t) : style === "Tapered" ? 3.8 * (1 - t) : 0;
}

// Project each stroke onto the surface, keeping its centre embedded in the solid.
function expression(d: Design, add: Add, map: (u: number, v: number) => XYZ, k: number) {
  const f = d.sculpt.face;
  if (f === "None") return;
  const stage = d.starter === "mushroom" ? "shell" : "lid";
  const side = stage === "shell" || d.starter === "cat";
  const dot = (x: number, y: number, w: number, h: number) =>
    bead([0,0,0], [w * k, (side ? 1.35 : h) * k, (side ? h : 1.35) * k])
      .rotateZ(side ? x / 17 : 0).translate(...map(x, y));
  const line = (pts: XY[], width = .65) => cord(pts.map(([u, v]) => map(u, v)), width * k);
  const face: Mesh[] = [], cheeks: Mesh[] = [], lights: Mesh[] = [];
  for (const sign of sides) {
    const x = 5.6 * sign;
    const r = f === "Shy" ? 1 : f === "Excited" ? 2.08 : 1.64;
    face.push(f === "Sleepy" ? line([[x - 1.6, 0], [x, -.9], [x + 1.6, 0]]) : dot(x, 0, r, r * 1.14));
    if (f !== "Sleepy" && f !== "Minimal") {
      const [u, v, z] = map(x, 0), offset = r * k * .28, w = Math.max(.38, .31 * r * k);
      lights.push(bead([u - offset, v + (side ? -1.16 * k : -.24*k), z + (side ? offset : 1.28 * k)], [w,w,w]));
    }
    if (f === "Grumpy") face.push(line([[x - sign * 1.4, 2.5], [x + sign * 1.6, 3.8]]));
    if (f !== "Minimal") cheeks.push(dot(sign * 9, -2.1, f === "Shy" ? 2.85 : 1.9, f === "Shy" ? 1.55 : 1));
  }
  if (f === "Excited") face.push(dot(0, -1.65, 1.8, 2));
  else if (f === "Silly") {
    face.push(line([[-2, -.9], [0, -1.45], [2, -.9]]));
    cheeks.push(dot(.55, -2.5, 1.12, 1.35));
  } else if (f === "Grumpy") face.push(line([[-1.9, -2], [0, -.9], [1.9, -2]]));
  else if (f === "Happy" && d.starter === "cat") {
    face.push(dot(0, -.46, .91, .62));
    for (const sign of sides) face.push(line([[0, -.75], [sign * .8, -1.8], [sign * 1.72, -1.9], [sign * 2.48, -1.32]], .48));
  }
  else if (f !== "Minimal") face.push(line([[-2, -1], [-1, -1.9], [0, -2.14], [1, -1.9], [2, -1]]));
  add("face", "Expression", d.colors.detail, face, stage);
  add("blush", "Cheeks", d.colors.accent, cheeks, stage);
  add("glints", "Eye highlights", d.colors.cream, lights, stage);
}

function paw(s: SculptOptions, c: Design["colors"], add: Add, R: number, r: number, z: number, H: number, lid: Paths) {
  const pads = toes(s.animal, R);
  add("toes", "Toe beans", c.accent, pads.map(({ x, y, size, a }) =>
    bead([0, 0, 0], [size * .69, size * .79, size * .7]).rotateZ(-a).translate(x, y, H - .25)), "shell");
  if (s.claws) add("claws", "Claws", c.cream, pads.map(({ x, y, size, a }) =>
    bead([0, size * .83, 0], [size * .22, size * .44, size * .27]).rotateZ(-a).translate(x, y, H - .5)), "shell");
  add("crown", "Paw pad", c.lid, [pillow(lid, [0, 0], z, .51 * r, "palm")]);
}

function egg(d: Design, add: Add, R: number, r: number, z: number, H: number) {
  const s = d.sculpt, c = d.colors;
  const radius = r * s.yolk / 100, rise = radius * .82, k = radius / 17;
  const surface = (x: number, y: number): XYZ =>
    [x, y, z + rise * Math.sqrt(Math.max(0, 1 - (x*x + y*y) / radius**2))];
  add("crown", "Yolk", c.lid, [pillow(circle(0, 0, radius, 160), [0, 0], z, rise)]);
  expression(d, add, (u, v) => surface(u * k, (v - 2) * k), k);
  // A plump, irregular white with a soft rolled edge and a straight inner bore.
  const section: XY[] = Array.from({ length: 32 }, (_, i) => {
    const theta = tau * i / 32;
    return [(1 + Math.cos(theta)) / 2, Math.sin(theta)];
  });
  const inner = r + d.fit.skirtGap + .04;
  add("white", "Fried egg", c.shell, [mould(section, 224, (t, h, a) => {
    const edge = R * eggRadius(s.white, a);
    return [inner + t * (edge - inner), H + (s.pan ? .32 : -.57) + h * (3.26 + .42 * Math.cos(4*a))];
  })], "shell");
  if (s.pan) {
    const rim = R * 1.69, end = rim + 1.23 * R;
    const handle = union(contour([[rim - 2, -4.4], [rim + 8, -4.2], [end, -6], [end + 5.8, 0],
      [end, 6], [rim + 8, 4.2], [rim - 2, 4.4], [rim - 4, 0]]));
    const hole = circle(end, 0, 2.55);
    add("pan", "Pan rim and handle", c.trim, [
      extrude(ring(rim, rim - 2.3), 6.5, H - 2.2, .9),
      extrude(subtract(handle, hole), 6.5, H - 5.4, 1.18),
      mould(ovalSection(rim - .65, H + 3.5, 1.2, .92)),
    ], "shell");
    add("rivet", "Handle rivets", c.cream, [-1, 1].map(sign =>
      bead([rim + 4, sign * 1.95, H + 1.08], [1.1, 1.1, .47])), "shell");
  }
}

// The rough feet of a macaron are rings with a fine, irregular crumb.
function crumb(radius: number, z: number, phase: number) {
  return mould(ovalSection(radius - 1.48, z, 1.56, 1.34), 360, (r, v, a) => {
    const t = v - z, w = Math.max(0, (r - radius + 1.48) / 1.56);
    const noise = Math.cos(51*a + 4*t + phase) + .76 * Math.sin(77*a - 2*t) + .6 * Math.cos(39*a + 7*t);
    return [r + .24 * noise * w, v + .18 * Math.cos(37*a + phase) + .15 * Math.sin(62*a)];
  });
}

function macaron(d: Design, add: Add, R: number, r: number, z: number, H: number) {
  const s = d.sculpt, c = d.colors;
  const radius = R * 1.17, rise = radius * .375;
  // The upper biscuit overhangs the cream. Only its central collar descends
  // into the lower biscuit. The two textured edges clear one another at full travel.
  const bottom = H + Math.max(4.6, d.fit.travel) + .65;
  const equator = bottom + 2.36;
  const creamZ = H - s.filling + .04;
  const side: XY[] = Array.from({ length: 52 }, (_, i) => {
    const t = i * tau / 208;
    return [radius * Math.cos(t), equator + rise * Math.sin(t)];
  });
  add("crown", "Upper biscuit", c.lid, [turned([[0, bottom], [radius - 2.4, bottom],
    [radius - 1, bottom + .45], [radius - .26, bottom + 1.1], ...side, [0, equator + rise]])]);
  add("neck", "Cream centre", c.cream, [extrude(circle(0, 0, r, 160), bottom - z + .45, z, .3)]);
  add("sugarEdge", "Upper crumb", c.lid, [crumb(radius, bottom + 1.58, 1)]);
  add("filling", "Buttercream", c.cream, [mould(ovalSection(R, creamZ + s.filling / 2, 1, s.filling / 2, 32), 160,
    (u, v) => [R + (u - R) * (u < R ? Math.min(2, d.shell.wall - .1) : 1.36), v])], "shell");
  const waist = Math.max(4.8, creamZ - 2.9);
  const section: XY[] = [[R - 1, 1.4], [R - .5, 1.4]];
  for (let i = 0; i <= 24; i++) {
    const a = i * tau / 96;
    section.push([R + (radius - R) * Math.sin(a), 1.4 + (waist - 1.4) * (1 - Math.cos(a))]);
  }
  section.push([radius - .2, waist + 1], [radius - 1.1, creamZ], [R - 1, creamZ]);
  add("biscuit", "Lower biscuit", c.shell, [mould(section)], "shell");
  add("crumb", "Lower crumb", c.shell, [crumb(radius, creamZ - 1.28, 0)], "shell");
  const surface = (x: number, y: number): XYZ =>
    [x, y, equator + rise * Math.sqrt(Math.max(0, 1 - (x*x + y*y) / radius**2))];
  const k = radius / 18.7;
  expression(d, add, (u, v) => surface(u * k, (v - 8.1) * k), k);
  const sugar: Mesh[][] = [[], []];
  // Distribute jimmies over the exposed biscuit without crossing the eyes.
  const sites: XY[] = [];
  for (let i = 0; sites.length < s.sprinkles && i < 400; i++) {
    const [x, y] = polar(.85 * radius * Math.sqrt((i * .618 + .37) % 1), i * 2.13);
    if (s.face !== "None" && y < -k && Math.abs(x) < 12 * k) continue;
    if (sites.some(([u, v]) => Math.hypot(u - x, v - y) < 3.3 * k)) continue;
    const [dx, dy] = polar(.9 * k, i * 1.71);
    const start = new THREE.Vector3(...surface(x - dx, y - dy));
    const end = new THREE.Vector3(...surface(x + dx, y + dy));
    const axis = end.clone().sub(start);
    const sprinkle = turned(Array.from({ length: 12 }, (_, j): XY => {
      const a = (j < 6 ? j - 5 : j - 6) * Math.PI / 10;
      return [.75 * k * Math.cos(a), .75 * k * Math.sin(a) + (j < 6 ? -.5 : .5) * axis.length()];
    }), 16);
    sprinkle.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis.normalize()));
    sugar[sites.length % 2].push(sprinkle.translate(...surface(x, y)));
    sites.push([x, y]);
  }
  sugar.forEach((g, i) => add("sugar" + i, "Sprinkles", i ? c.cream : c.trim, g));
}

function panic(d: Design, add: Add, R: number, r: number, z: number, H: number) {
  const s = d.sculpt, c = d.colors, h = z + 11.5;
  // A narrow plunger and a knurled cap above the bezel at full travel.
  const flange = H + Math.max(4.6, d.fit.travel) + 2.05;
  const peak = Math.max(h, flange + 4.4);
  const shoulder: XY[] = Array.from({ length: 46 }, (_, i) => {
    const a = i * tau / 180;
    return [r * (.82 + .2 * Math.cos(a)), peak - 2.8 + 2.8 * Math.sin(a)];
  });
  add("crown", "Push button", c.lid, [turned([[0, z], [r * .83, z], [r * .83, flange],
    [r * .97, flange], [r * 1.02, flange + .68], ...shoulder, [0, peak]])]);
  const gripZ = (peak - 2.8 + flange) * .5;
  add("grip", "Knurled edge", c.lid, [mould(ovalSection(r * 1.017, gripZ, .65, 1.24), 360,
    (u, v, a) => [u + .25 * Math.cos(40*a), v])]);
  add("label", "Button text", c.cream, [lettering(s.label, r * 1.45, r * .56)?.translate(0, 0, peak) ?? null]);
  const housing = bodyOutline(d, circle(0, 0, R, 160));
  const inset = subtract(housing, circle(0, 0, R - .18, 160));
  add("gasket", "Housing gasket", c.detail, [extrude(inset, 1.4, H * .64 - .7, .29)], "shell");
  add("rim", "Bezel", s.stripes ? c.accent : c.detail, [extrude(ring(R * 1.17, R - .43), 1.8, H - .55, .4)], "shell");
  if (s.stripes) {
    const bands = Array.from({ length: 20 }, (_, i) => {
      const a = i * tau / 20;
      return fromPoints([[polar(R, a), polar(R * 1.15, a + .1), polar(R * 1.15, a + .25), polar(R, a + .15)]]);
    });
    add("stripes", "Hazard stripes", c.detail, [extrude(bands.flat(), .5, H + 1.01)], "shell");
  }
  if (s.housing === "Square") {
    const screws = sides.flatMap(x => sides.map(y => [x * R * .96, y * R * .96] as XY));
    const size = .116 * R;
    add("bolts", "Fasteners", c.detail, screws.map(p => extrude(circle(...p, size * 1.14), .82, H - .46, .24)), "shell");
    add("slots", "Cross-head screws", c.cream, screws.map(([x, y], i) => {
      const slot = union(bar([-.58 * size,0],[.58 * size,0], .32 * size),bar([0,-.58 * size],[0,.58 * size], .32 * size));
      return extrude(subtract(circle(0, 0, size * .88), slot), .87, H + .18, .14)?.rotateZ(i * 1.08).translate(x,y,0) ?? null;
    }), "shell");
  }
}

function cat(d: Design, add: Add, R: number, r: number, z: number, H: number) {
  const s = d.sculpt, c = d.colors, rise = .95 * r, box = R * 1.075;
  add("crown", "Cat head", c.lid, [pillow(circle(0, 0, r, 160), [0, 0], z, rise)]);
  const ears: Mesh[] = [], inner: Mesh[] = [], markings: Mesh[] = [];
  const front = (x: number, v: number): XYZ => [x, -r * Math.sqrt(Math.max(0, 1 - (x / r)**2 - (v / rise)**2)), z + v];
  for (const sign of sides) {
    const folded = s.ears === "Folded", point = s.ears === "Pointy";
    const ear = (inset: boolean) => {
      const g = new THREE.SphereGeometry(1, 40, 24);
      const p = g.attributes.position;
      if (point) for (let i = 0; i < p.count; i++) {
        const f = 1 - .62 * p.getZ(i);
        p.setXY(i, p.getX(i) * f, p.getY(i) * f);
      }
      g.computeVertexNormals();
      const k = (inset ? .61 : 1) * r;
      return g.scale(.275 * k, .224 * k, (point ? .48 : .29) * k)
        .rotateY(sign * (folded ? 1.2 : .33)).rotateX(folded ? .95 : .12)
        .translate(sign * .57 * r, (inset ? -.16 : 0) * r, z + (folded ? .76 : .88) * r);
    };
    ears.push(ear(false));
    inner.push(ear(true));
    if (s.fur === "Bicolour" || s.fur === "Patches") {
      // Thin, curved markings leave the raised expression visible.
      const bib = s.fur === "Bicolour";
      const patch = bead([0, 0, 0], bib ? [.22 * r, .38, .185 * r] : [.22 * r, .38, .22 * r]);
      const p = patch.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = sign * (bib ? .135 : .51) * r + p.getX(i);
        const v = (bib ? .31 : sign > 0 ? .56 : .32) * rise + p.getZ(i);
        const [, y, height] = front(x, v);
        p.setXYZ(i, x, y + p.getY(i), height);
      }
      patch.computeVertexNormals();
      markings.push(patch);
    }
  }
  if (s.fur === "Tabby") for (const i of [-1, 0, 1]) {
    // Taper the stripes into the forehead and follow the head surface.
    const mark = bead([0, 0, 0], [1, 1, 1]);
    const p = mark.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const y = p.getY(j);
      const x = i * (.205 + .033*y) + .078 * p.getX(j) * (1 + .52 * y);
      const v = -.15 + y * (i === 0 ? .57 : .49);
      p.setXYZ(j, r*x, r*v, z + rise * Math.sqrt(1 - x*x - v*v) + .54 * p.getZ(j));
    }
    mark.computeVertexNormals();
    markings.push(mark);
  }
  add("ears", "Cat ears", c.lid, ears);
  add("inner", "Inner ears", c.accent, inner);
  add("markings", "Fur pattern", c.trim, markings);
  expression(d, add, (u, v) => front(u * r / 18, rise * .50 + v * r / 18), r / 18);
  // The folds hinge outwards, leaving the entire central bore clear.
  const flaps = sides.map(sign => {
    const w = 7.7, flap = extrude(roundRect(0, 0, w, box * 1.93, 1.35), 1.7, -.85, .4)!;
    return flap.translate(sign * w * .38, 0, 0).rotateY(-sign * .74).translate(sign * (box - .56), 0, H - .42);
  });
  const edge = roundRect(0, 0, box * 2 + .7, box * 2 + .7, R * .18);
  add("fold", "Box flaps", c.shell, [...flaps, extrude(subtract(edge, circle(0, 0, R - .5, 128)), 2.35, H - 2.08, .48)], "shell");
  const paws = sides.flatMap(sign => {
    const x = sign * .65 * R;
    return [bead([x, -.97*R, H + .7], [.2*R, .175*R, .165*R]),
      ...[-1,0,1].map(n => bead([x + n * .103*R, -1.09*R, H + .42 - n*n*.42],
        [.073*R, .085*R, .1*R]))];
  });
  add("paws", "Little paws", c.lid, paws, "shell");
  const tape = extrude(roundRect(0, 0, box * .49, H * .62, .38), .86, -.38)!;
  add("tape", "Packing tape", c.cream, sides.map(sign => tape.clone().rotateX(Math.PI/2).rotateZ(sign * Math.PI/2)
    .translate(sign * box, 0, H * .68)), "shell");
  add("label", "Box text", c.cream, [lettering(s.label, 1.52 * R, H * .37)?.rotateX(Math.PI / 2).translate(0, -box, H * .42) ?? null], "shell");
}

function mushroom(d: Design, add: Add, R: number, r: number, z: number, H: number) {
  const s = d.sculpt, c = d.colors;
  const radius = R * ({ Round: 1.53, Pointed: 1.48, Bell: 1.45, Wide: 1.82 })[s.cap];
  const base = H + Math.max(4.6, d.fit.travel) + .9;
  const h = s.height, lip = 3.2;
  const profile = (t: number) => {
    const dome = Math.sqrt(Math.max(0, 1 - t*t));
    const f = s.cap === "Pointed" ? (1 - t) ** 1.25 :
      s.cap === "Bell" ? (1 - t ** 3) ** 3 : s.cap === "Wide" ? 1 - t*t : dome;
    return base + lip + h * f;
  };
  const curve: XY[] = Array.from({ length: 64 }, (_, i) => {
    const t = Math.cos(i * tau / 256);
    return [radius * t, profile(t)];
  });
  const edge: XY[] = Array.from({ length: 13 }, (_, i) => {
    const a = i * tau / 52;
    return [radius - lip + lip * Math.sin(a), base + lip * (1 - Math.cos(a))];
  });
  add("crown", "Mushroom cap", c.lid, [turned([[0, base], ...edge, ...curve, [0, profile(0)]])]);
  add("neck", "Cap collar", c.shell, [extrude(circle(0, 0, r, 128), base - z + .6, z, .32)]);
  // Radial gills rise into the underside. Keep their lowest point above the
  // fixed stem even at full travel, with a smooth collar over the MX plate.
  const underside = base - .3, outer = radius - lip + .25;
  add("gills", "Fluted cap underside", c.cream, [mould([
    [r * .88, base + .5], [r * .88, base + .12], [r * .98, underside + .18],
    [outer - 3, underside], [outer - .5, underside + .09], [outer, base + .12], [outer, base + .55],
  ], 288, (u, v, a) => [u, v + .19 * Math.cos(36*a)])]);
  const spots: Mesh[] = [];
  for (let i = 0; i < s.spots; i++) {
    const t = .94 * Math.sqrt((i + .52) / s.spots);
    let a = 2.4 * i - 1.3;
    if (s.accessory !== "None" && s.accessory !== "Crown" && Math.cos(a + 2.28) > .88 && t > .48) a += .75;
    const slope = (profile(t - .001) - profile(t + .001)) / (.002 * radius);
    const size = s.spotSize * .5 * (i % 3 === 1 ? .8 : 1);
    spots.push(bead([0, 0, 0], [size, size, .97], Math.atan(slope)).rotateZ(a).translate(...polar(t * radius, a), profile(t)));
  }
  add("spots", "Cap spots", c.cream, spots);
  const k = Math.min(R / 18, 1.18);
  const body = (x: number, v: number): XYZ => [x, -Math.sqrt((R + stemRelief(s.stem, v / H))**2 - x*x), v];
  expression(d, add, (u, v) => body(u * k, H * .59 + v * k), k);
  const label = lettering(s.label, R * 1.13, 5.2);
  if (label) {
    const p = label.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, height] = body(p.getX(i), 5.7 + p.getY(i));
      p.setXYZ(i, x, y - p.getZ(i), height);
    }
    label.computeVertexNormals();
    add("label", "Name", c.detail, [label], "shell");
  }
  const ornament: (Mesh | null)[] = [];
  if (s.accessory === "Crown") {
    const peak = profile(0);
    ornament.push(extrude(ring(6, 4), 5, peak - 3));
    for (let i = 0; i < 6; i++) {
      const [x, y] = polar(5, i * tau / 6);
      ornament.push(new THREE.ConeGeometry(2.35, 5, 24).rotateX(Math.PI / 2).translate(x, y, peak + 4),
        bead([x, y, peak + 6], [1, 1, 1]));
    }
    ornament.push(extrude(circle(0, 0, 4.4), 5, peak - 5.5));
  } else if (s.accessory !== "None") {
    const t = .72, a = -2.28, p: XYZ = [...polar(t * radius, a), profile(t)];
    const tilt = Math.atan((profile(t - .01) - profile(t + .01)) / (.02 * radius));
    const place = (g: Mesh) => g.rotateY(tilt).rotateZ(a).translate(...p);
    if (s.accessory === "Flower") {
      for (let i = 0; i < 5; i++) ornament.push(place(bead([3.1, 0, .25], [3, 2.1, 1.65]).rotateZ(i * tau / 5)));
      add("pollen", "Flower centre", c.cream, [place(bead([0, 0, 1], [2.4, 2.4, 2.1]))]);
    } else if (s.accessory === "Leaf") {
      ornament.push(place(bead([0, 0, 0], [3.8, 7, 1.9])));
      add("vein", "Leaf vein", c.cream, [place(bead([0, 0, 1.5], [.55, 5, .64]))]);
    } else {
      for (const sign of sides) ornament.push(place(bead([0, 3.8 * sign, .4], [3.8, 3.35, 2.25])));
      ornament.push(place(bead([0, 0, 1.35], [2.55, 2.35, 2.45])));
    }
  }
  add("accessory", s.accessory, c.trim, ornament);
}

export function sculptCharacter(id: Character, lid: Paths, top: number, H: number, d: Design) {
  const parts: Part[] = [];
  const add: Add = (key, name, color, meshes, stage = "lid") => {
    if (meshes.some(Boolean)) parts.push({ key: "sculpt-" + key, name, color, geo: mergeSimple(meshes), stage, print: true });
  };
  const r = bounds(lid)!.w / 2, R = r + d.fit.skirtGap + d.shell.wall, z = top - .3;
  switch (id) {
    case "paw": paw(d.sculpt, d.colors, add, R, r, z, H, lid); break;
    case "macaron": macaron(d, add, R, r, z, H); break;
    case "egg": egg(d, add, R, r, z, H); break;
    case "panic": panic(d, add, R, r, z, H); break;
    case "cat": cat(d, add, R, r, z, H); break;
    case "mushroom": mushroom(d, add, R, r, z, H); break;
  }
  return parts;
}
