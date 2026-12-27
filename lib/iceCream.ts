import * as THREE from "three";
import type { Part } from "./build";
import type { Design } from "./types";
import type { IceCream, SculptOptions } from "./starters";
import { scoopFile, type SculptFiles } from "./iceCreamModels";
import { bounds, mergeSimple, type Paths } from "./geom";
import { bead, cord, crownHeight, mould, tau, type XY, type XYZ } from "./sculptPrimitives";

type Mesh = THREE.BufferGeometry;
type Cone = SculptOptions["cone"];
const { smoothstep, lerp } = THREE.MathUtils;
const sides = [-1, 1];

/* ---------------- surfaces ---------------- */

/** Heights and radii a cone is drawn between. The switch sits in the narrow
 * part, `waist`, from `base` up to `deck`. The button slides above it. A scoop
 * that caps the cone reaches down to `hem`, and to `hood` on a full press. */
export interface ConeFrame { R: number; H: number; deck: number; waist: number; base: number; bore?: number; hem?: number; hood?: number }

/** The groove sculpted under a capping scoop, from tools/blender/ice_cream.py. */
const HOOD = { core: 19.7, skirt: 23.8, hem: -6.5, ceiling: 7.8 };

/** Height of the solid foot under the switch, in mm. */
export const FEET: Record<Cone, number> = {
  "Cake cone": 12, "Waffle cone": 20, "Sugar cone": 20, "Waffle bowl": 1.5, "Paper cup": 7,
};

// A raised rib with soft shoulders where the phase passes a whole turn.
const rib = (phase: number, width: number) => {
  const t = Math.abs(phase / tau - Math.round(phase / tau)) / width;
  return t >= 1 ? 0 : (1 - t * t) ** 1.5;
};
const between = (z: number, a: number, b: number, soft: number) => smoothstep(z, a, a + soft) * (1 - smoothstep(z, b - soft, b));
const roll = (z: number, at: number, h: number) => Math.sqrt(Math.max(0, 1 - ((z - at) / h) ** 2));

/** Outer radius of a cone at a height and angle, with its moulded detail. */
export function coneRadius(style: Cone, f: ConeFrame, z: number, a: number) {
  const { R, H, deck, waist, base } = f;
  // Under a capping scoop the cone is a slim sleeve without a lip.
  const under = f.hood === undefined ? 0 : smoothstep(z, f.hood - 2.5, f.hood), sleeve = (f.bore ?? R - 2.2) + 1.2;
  const rim = (size: number) => (1 - under) * size * roll(z, H - 1.75, 1.75);
  if (style === "Cake cone") {
    // Flat-bottomed wafer: waffle grid, a band of flutes, then a plain cup.
    const slope = .15, body = waist + slope * (z - base);
    const flutes = deck - .28 * deck - 1.2;
    const n = 13, run = n * Math.log(Math.max(1, waist + slope * (z - base))) / slope;
    const grid = Math.max(rib(n * a + run * .82, .13), rib(n * a - run * .82, .13)) * between(z, 1, flutes, .7);
    const tabs = .8 * smoothstep(Math.abs(((22 * a / tau) % 1 + 1) % 1 - .5), .06, .16) * between(z, flutes + .4, deck - .6, .5);
    const shoulder = smoothstep(z, deck - 2.6, deck + .5);
    const cup = lerp(R + .55 * smoothstep(z, deck, H), sleeve, under) + .75 * roll(z, deck + 1.5, 1.5);
    return lerp(body + .85 * grid + tabs, cup, shoulder) + rim(1.55);
  }
  if (style === "Paper cup") {
    const line = (f.bore ?? R - 2.2) + 1.3 + .115 * (z - deck);
    return line + rim(1.6) + .45 * roll(z, 1.2, 1.2);
  }
  if (style === "Waffle bowl") {
    // The petals open towards the lip and fade out where the switch sits.
    const t = Math.min(1, Math.max(0, z / H)), open = t ** 2.2;
    const n = 20, run = n * z / R;
    const grid = Math.max(rib(n * a + run * .9, .12), rib(n * a - run * .9, .12)) * between(z, .8, H - 2.2, .8);
    return R - 2.4 * (1 - t) ** 1.5 + open * (2.1 + .95 * Math.cos(9 * a)) + .75 * grid + .5 * rim(1);
  }
  // Rolled cones: a straight taper with one lapped edge winding up the side.
  const sugar = style === "Sugar cone";
  const slope = .36, line = waist + slope * (z - base);
  const open = Math.min(line, R + .9) - .35 * Math.exp(-(((line - R - .9) / 2) ** 2));
  const body = lerp(open, Math.min(open, sleeve), under);
  const turn = (((a + 1.15 - .021 * (z - H)) / tau) % 1 + 1) % 1;
  const lap = 1.05 * (1 - under) * (1 - turn) ** 2.2 * smoothstep(turn, 0, .012);
  const run = Math.log(Math.max(1.5, body)) / slope;
  const top = H - (sugar ? 5.2 : 2.6);
  let relief: number;
  if (sugar) {
    relief = .8 * Math.max(rib(20 * a, .15), rib(tau * z / 3.4, .16)) * between(z, 1, top, .6)
      + .5 * smoothstep(z, top - .2, top + .6) + .4 * rib(36 * a, .2) * between(z, top + .9, H - 1.7, .5);
  } else {
    const n = 11;
    relief = .95 * Math.max(rib(n * (a + run * .92), .115), rib(n * (a - run * .92), .115)) * between(z, .8, top, .8);
  }
  return Math.max(3, body) + lap * smoothstep(z, 0, 3) + relief + rim(sugar ? .7 : 1.15);
}

// Repeatable lattice noise around the vertical axis, for hand-scooped sides.
export function wobble(x: number, y: number, z: number) {
  const hash = (i: number, j: number, k: number) => {
    let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1;
  };
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  const [u, v, w] = [ease(x - i), ease(y - j), ease(z - k)];
  let sum = 0;
  for (const di of [0, 1]) for (const dj of [0, 1]) for (const dk of [0, 1])
    sum += (di ? u : 1 - u) * (dj ? v : 1 - v) * (dk ? w : 1 - w) * hash(i + di, j + dj, k + dk);
  return sum;
}

/** The upturned scoop: torn, dragged pits over a dome that rounds in at the top. */
export function meltRadius(R: number, H: number, z: number, a: number) {
  const x = R * Math.cos(a), y = R * Math.sin(a), t = z / H;
  const warp = 1.3 * wobble(x * .14, y * .14, z * .14);
  const tear = wobble(x * .16 + 40, y * .16, z * .4 + warp), small = wobble(x * .36, y * .36 + 30, z * .8 + warp);
  const pits = 1.35 * smoothstep(tear, .04, .5) + .6 * smoothstep(small, .1, .6);
  return R + 1.1 * Math.sin(Math.PI * Math.min(1, t * 1.05)) - 1.5 * t ** 4 - pits * between(z, 2, H - .3, 1.4)
    + .55 * wobble(x * .1, y * .1 + 9, z * .12);
}

/** How the shell of an ice cream is shaped, for the wall builder. */
export function iceShell(id: IceCream, frame: ConeFrame, s: SculptOptions) {
  // Under the bore the wall widens at about 45 degrees, so the cup keeps
  // 1.2 mm around the button and needs no supports.
  const at = (z: number, a: number) => id === "melted" ? meltRadius(frame.R, frame.H, z, a)
    : Math.max(coneRadius(s.cone, frame, z, a), (frame.bore ?? 0) + 1.2 - Math.max(0, frame.deck - z) * 1.05);
  return {
    radius: at,
    relief: (x: number, y: number, z: number) => at(z, Math.atan2(y, x)) - Math.hypot(x, y),
  };
}

/** Cover part of a surface with a second colour. Closed along all four edges. */
function patch(at: (z: number, a: number) => number, a0: number, a1: number, z0: (a: number) => number, z1: (a: number) => number,
  raise: number, sink: number, columns: number, rows: number) {
  const xyz: number[] = [], index: number[] = [];
  const id = (i: number, j: number, layer: number) => (i * (rows + 1) + j) * 2 + layer;
  for (let i = 0; i <= columns; i++) for (let j = 0; j <= rows; j++) {
    const a = lerp(a0, a1, i / columns), z = lerp(z0(a), z1(a), j / rows), r = at(z, a);
    for (const q of [r + raise, r - sink]) xyz.push(q * Math.cos(a), q * Math.sin(a), z);
  }
  const quad = (a: number, b: number, c: number, d: number) => index.push(a, b, c, a, c, d);
  for (let i = 0; i < columns; i++) for (let j = 0; j < rows; j++) {
    quad(id(i, j, 0), id(i + 1, j, 0), id(i + 1, j + 1, 0), id(i, j + 1, 0));
    quad(id(i, j, 1), id(i, j + 1, 1), id(i + 1, j + 1, 1), id(i + 1, j, 1));
  }
  for (let i = 0; i < columns; i++) {
    quad(id(i, 0, 1), id(i + 1, 0, 1), id(i + 1, 0, 0), id(i, 0, 0));
    quad(id(i, rows, 0), id(i + 1, rows, 0), id(i + 1, rows, 1), id(i, rows, 1));
  }
  for (let j = 0; j < rows; j++) {
    quad(id(0, j, 0), id(0, j + 1, 0), id(0, j + 1, 1), id(0, j, 1));
    quad(id(columns, j, 1), id(columns, j + 1, 1), id(columns, j + 1, 0), id(columns, j, 0));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/* ---------------- faces ---------------- */

export type Paint = (key: string, name: string, color: string, ...pieces: Mesh[]) => void;
/** Where a feature sits: a point on the skin, how far it turns and leans back. */
export type Skin = (u: number, v: number) => { at: XYZ; yaw: number; tilt: number };

export function drawFace(face: SculptOptions["face"], c: Design["colors"], paint: Paint, skin: Skin, k: number,
  /** Bigger eyes, with the mouth and cheeks raised to sit between them. */ { eye, lift } = { eye: 1, lift: 0 }) {
  if (face === "None") return;
  const on = (u: number, v: number, g: Mesh) => {
    const { at, yaw, tilt } = skin(u * k, v * k);
    return g.scale(k, k, k).rotateX(-tilt).rotateZ(yaw).translate(...at);
  };
  const oval = (w: number, d: number, h: number) => bead([0, 0, 0], [w, d, h]);
  const stroke = (points: XY[], r: number) => cord(points.map(([u, v]) => {
    const [x, y, z] = skin(u * k, v * k).at;
    return [x, y, z];
  }), r * k);
  const ink: Mesh[] = [], blush: Mesh[] = [], glints: Mesh[] = [];
  for (const s of sides) {
    const x = 6.1 * s;
    if (face === "Shocked") {
      for (const q of sides) ink.push(stroke([[x - 1.75, -1.75 * q], [x, 0], [x + 1.75, 1.75 * q]], .68));
      continue;
    }
    if (face === "Sleepy") ink.push(stroke([[x - 1.8, .2], [x, -.8], [x + 1.8, .2]], .62));
    else {
      const r = Math.min(face === "Excited" ? 2.25 : 1.85, eye > 1 ? 1.95 : 9) * eye;
      ink.push(on(x, 0, oval(r, 1.3 * eye, r * (eye > 1 ? 1.04 : 1.12))));
      glints.push(on(x - .55 * eye, .72 * eye, oval(.58 * eye, 1.5 * eye, .58 * eye)));
      if (face === "Sad" || face === "Grumpy") {
        const inner = face === "Sad" ? 1 : -1;
        ink.push(stroke([[x - 1.7 * s, 3.3 * eye + .55 * inner], [x, 3.3 * eye], [x + 1.7 * s, 3.3 * eye - .55 * inner]], .5));
      }
    }
    blush.push(on(x + (3.1 + .5 * lift) * s, -3 + .75 * lift, lift ? oval(1.35, .8, .95) : oval(1.75, .95, 1.2)));
  }
  if (face === "Shocked") ink.push(on(0, -4.3 + 2 * lift, oval(1.8, 1.9, 2.3)));
  else if (face === "Excited") ink.push(on(0, -3.2 + lift, oval(1.9, 1.3, 1.8)));
  else {
    const bend = face === "Sad" || face === "Grumpy" ? -1 : 1;
    ink.push(stroke([-1, -.55, 0, .55, 1].map((t): XY => [(lift ? 1.85 : 2.25) * t, -3.1 + lift + bend * (1.5 * t * t - .75)]), .62));
    if (face === "Silly") blush.push(on(.4, -4.6 + lift, oval(1.15, 1.35, 1.4)));
  }
  paint("face", "Face", c.detail, ...ink);
  paint("blush", "Cheeks", c.accent, ...blush);
  paint("glints", "Eye highlights", c.cream, ...glints);
}

/** Features on the upright front of the shell. */
const wallSkin = (at: (z: number, a: number) => number, mid: number): Skin => (u, v) => {
  const z = mid + v, r0 = at(z, -Math.PI / 2), a = u / r0;
  // Rest on the ribs next to the feature, not in a groove between them.
  let r = 0;
  for (const da of [-.07, 0, .07]) for (const dz of [-1.1, 0, 1.1]) r = Math.max(r, at(z + dz, a + da - Math.PI / 2));
  return { at: [r * Math.sin(a), -r * Math.cos(a), z], yaw: a, tilt: 0 };
};

/* ---------------- toppings ---------------- */

/** Where a topping rests on each shape, seen from above. `stick` is behind the peak. */
interface Spot {
  seat: XY; sink: number; stick: XY; turn: number;
  /** Sprinkles land above `limit` and within `spread` of the middle. */
  limit: number; spread: number;
  /** Middle of the face across and up, and its size. Piped shapes wear theirs on the cone. */
  face?: XYZ;
}
const SPOTS: Record<string, Spot> = {
  soft: { seat: [-7.4, -6.6], sink: 0, stick: [9.4, 2.4], turn: -1.3, limit: 0, spread: 18.6 },
  twist: { seat: [.6, 0], sink: 5, stick: [7.6, 5], turn: -.9, limit: 0, spread: 18.6 },
  "scoop-over": { seat: [0, 0], sink: 0, stick: [10.5, 9.3], turn: -.55, limit: 12, spread: 24, face: [0, 16.5, 1.2] },
  "scoop-in": { seat: [0, 0], sink: 0, stick: [8.5, 7.5], turn: -.55, limit: 0, spread: 18.6, face: [0, 14.6, 1] },
  "double-over": { seat: [.8, 0], sink: 0, stick: [8.4, 6.9], turn: -.55, limit: 28, spread: 18.5, face: [.8, 37, 1] },
  "double-in": { seat: [.8, 0], sink: 0, stick: [6.8, 5.6], turn: -.55, limit: 17.5, spread: 15, face: [.8, 29.5, .8] },
};

function sprinkles(count: number, height: (x: number, y: number) => number, clear: (x: number, y: number, z: number) => boolean, low: number, radius: number) {
  const out: Mesh[][] = [[], []], sites: XYZ[] = [];
  const e = .7;
  for (let i = 0; sites.length < count && i < 1600; i++) {
    const r = radius * Math.sqrt(((i + 1) * .7548776) % 1), a = tau * (((i + 1) * .5698403) % 1);
    const x = r * Math.cos(a), y = r * Math.sin(a), z = height(x, y);
    if (z < low || !clear(x, y, z)) continue;
    const dx = height(x + e, y) - height(x - e, y), dy = height(x, y + e) - height(x, y - e);
    const normal = new THREE.Vector3(-dx, -dy, 2 * e).normalize();
    // Leave the steepest folds bare. A sprinkle there would hang in the air.
    if (normal.z < .36 || sites.some(([u, v, w]) => Math.hypot(u - x, v - y, w - z) < 3)) continue;
    const along = new THREE.Vector3(Math.cos(i * 2.4), Math.sin(i * 2.4), 0).projectOnPlane(normal).normalize();
    const ends = sides.map((s): XYZ => [x + s * 1.05 * along.x + .28 * normal.x, y + s * 1.05 * along.y + .28 * normal.y, z + s * 1.05 * along.z + .28 * normal.z]);
    out[sites.length % 2].push(sprinkle(ends[0], ends[1], .68));
    sites.push([x, y, z]);
  }
  return out;
}

// One closed capsule. Small enough that sixty of them stay light.
function sprinkle(a: XYZ, b: XYZ, r: number) {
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

/* ---------------- fitting ---------------- */

/** Thickness of a chocolate rim hidden under a capping scoop, in mm. */
const DIP_UNDER = .9;
type Fit = (x: number, y: number, z: number) => XYZ;

/** Whatever dips into the bore on a full press stays clear of its wall. */
const insideFit = (reach: number): Fit => (x, y, z) => {
  const r = Math.hypot(x, y), m = z < reach + .2 && r > 19.9 ? 19.9 / r : 1;
  return [x * m, y * m, z];
};

/** Reshape the groove under a capping scoop, whose size is `k` mm per unit,
 * around this cone. Takes the core's radius and the heights of the skirt's hem
 * and the groove's ceiling over the foot of the ice cream, all in mm. */
function overFit(k: number, mm: { core: number; hem: number; ceiling: number }): Fit {
  const middle = (HOOD.core + HOOD.skirt) / 2;
  const core = Math.min(mm.core / k, middle - .3), hem = mm.hem / k;
  const ceiling = Math.max(mm.ceiling / k, HOOD.ceiling);
  return (x, y, z) => {
    const r = Math.hypot(x, y);
    let m = 1;
    if (r < middle && z < HOOD.ceiling + 3)
      m = r <= HOOD.core ? core / HOOD.core : lerp(core, middle, (r - HOOD.core) / (middle - HOOD.core)) / r;
    // The core stands on the button, while the skirt hangs down beside it.
    const h = z >= HOOD.ceiling ? z + ceiling - HOOD.ceiling
      : r < middle ? z * ceiling / HOOD.ceiling
      : lerp(hem, ceiling, (z - HOOD.hem) / (HOOD.ceiling - HOOD.hem));
    return [x * m, y * m, h];
  };
}

/* ---------------- assembly ---------------- */

export interface IceInput {
  id: IceCream; lid: Paths; top: number; frame: ConeFrame & { bore: number }; travel: number; files?: SculptFiles;
}

export function sculptIceCream({ id, lid, top, frame, travel, files }: IceInput, d: Design) {
  const { colors: c, sculpt: s } = d;
  const parts: Part[] = [];
  const { radius: wall } = iceShell(id, frame, s);
  const { H, deck, bore } = frame;
  const { hem, hood } = frame;
  const over = id === "icecream" && hem !== undefined && hood !== undefined;
  // Tops are modelled around a button of radius 20. One that caps the cone is
  // sized by its skirt, which clears the cone by more than the bore does, so
  // the button still guides the press.
  let skirt = 0;
  if (over) {
    for (let z = hood; z < H; z += .3) for (let i = 0; i < 180; i++) skirt = Math.max(skirt, wall(z, tau * i / 180));
    skirt += (s.dippedRim ? DIP_UNDER : 0) + d.fit.skirtGap + .25;
  }
  const k = over ? skirt / HOOD.skirt : bounds(lid)!.w / 40;
  const push = (stage: "shell" | "lid"): Paint => (key, name, color, ...pieces) => {
    if (!pieces.length) return;
    const geo = mergeSimple(pieces);
    // Sink the ice cream slightly into the button.
    if (stage === "lid") geo.scale(k, k, k).translate(0, 0, top - .25);
    parts.push({ key: "sculpt-" + key, name, color, geo, stage, print: true });
  };
  const base = push("shell"), button = push("lid");
  // Below this height a moving part has to fit inside the bore.
  const reach = (H + (s.dippedRim ? .75 : 0) + travel + .3 - (top - .25)) / k;

  if (id === "melted") {
    melted(d, base, button, frame, bore, reach, wall);
    return parts;
  }

  /* cone details */
  if (s.cone === "Paper cup") {
    const n = 9;
    base("stripes", "Cup stripes", c.accent, ...Array.from({ length: n }, (_, i) => {
      const a = tau * i / n;
      return patch(wall, a - tau / n / 4, a + tau / n / 4, () => 3, () => H - 4.2, .32, .6, 12, 24);
    }));
  }
  if (s.dippedRim) {
    // Chocolate runs down from the lip and just over its inner edge.
    // Under a capping scoop only the ends of the runs show, so all are long.
    const depth = over ? H - deck - .8 : Math.min(8.5, H - deck - 1.5);
    const low = (a: number) => H - depth * (over ? .82 + .12 * Math.sin(5 * a + .6) + .06 * Math.sin(11 * a + 2)
      : .62 + .24 * Math.sin(5 * a + .6) + .14 * Math.sin(11 * a + 2));
    const steps = 18, inner = bore + .45;
    const section: XY[] = Array.from({ length: steps + 5 }, (_, i) => [i, 0]);
    base("rim", "Dipped rim", c.trim, mould(section, 288, (i, _z, a): XY => {
      const z0 = low(a);
      if (i <= steps) {
        const t = i / steps, z = lerp(z0, H - .9, t);
        const bead = over ? .3 * roll(z, z0 + 1, 1.15) + (DIP_UNDER - .3) * smoothstep(t, 0, .12)
          : .95 * roll(z, z0 + 1, 1.15) + .72 * smoothstep(t, 0, .12);
        return [wall(z, a) + bead * smoothstep(t, 0, .06) - .3 * (1 - smoothstep(t, 0, .06)), z];
      }
      return ([[(wall(H - 1.6, a) + bore) / 2 + .35, H + .7], [inner + .55, H + .55], [inner, H - .25], [bore + .8, z0]] as XY[])[i - steps - 1];
    }));
  }

  /* ice cream */
  const file = files?.[scoopFile(s)];
  if (!file) throw new Error("Could not load the ice cream. Reload the page to retry.");
  const fit = over ? overFit(k, { core: bounds(lid)!.w / 2 * .985, hem: hem! - top + .25, ceiling: reach * k }) : insideFit(reach);
  const lift = over ? Math.max(0, reach - HOOD.ceiling) : 0;
  const take = (name: string, source = file) => {
    const g = source[name].clone();
    if (source !== file) return g;
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...fit(p.getX(i), p.getY(i), p.getZ(i)));
    g.computeVertexNormals();
    return g;
  };
  const crown = take("crown"), solids = [crown];
  button("crown", "Ice cream", c.lid, crown);
  if (file.second) { const g = take("second"); solids.push(g); button("second", "Second scoop", c.extra, g); }
  if (file.fold && s.twoTone) { const g = take("fold"); solids.push(g); button("fold", "Second flavour", c.extra, g); }
  // A face sits on the ice cream, or on a chocolate shell covering it.
  const bare = [...solids];
  if (s.sauce !== "None") {
    const g = take(s.sauce === "Dipped" ? "dip" : "drizzle");
    solids.push(g);
    if (s.sauce === "Dipped") bare.push(g);
    button("sauce", s.sauce === "Dipped" ? "Chocolate shell" : "Sauce", c.trim, g);
  }

  /* toppings */
  const height = crownHeight(solids, 0);
  const spot = SPOTS[scoopFile(s)];
  const [x, y] = s.topping === "Wafer roll" || s.topping === "Chocolate flake" || s.topping === "Cookie" ? spot.stick : spot.seat;
  const z = height(x, y);
  const seated = x === spot.seat[0] && y === spot.seat[1];
  const put = (g: Mesh) => {
    if (seated) {
      // Lean out with the slope so a cherry nestles against the folds.
      const out = Math.min(.62, Math.hypot(x, y) / 14), cherry = s.topping === "Cherry";
      // Piped cream is broad. A smaller swirl fits on the side of a cone.
      if (s.topping === "Whip and cherry" && s.scoop === "Soft serve") g.scale(.66, .66, .66);
      return g.rotateY(out * Math.sign(x)).rotateX(-out * Math.sign(y)).translate(x * 1.06, y * 1.06, z - spot.sink * (cherry ? 1 : 1.6) - (cherry ? .6 : 1.8));
    }
    const flat = s.topping === "Cookie";
    return g.rotateX(-.3).rotateZ(flat ? spot.turn / 2 : spot.turn).translate(x, y, z + (flat ? 4.4 : 2.6));
  };
  const from = (name: string) => put(take(name, files!.toppers));
  if (s.topping !== "None" && !files?.toppers) throw new Error("Could not load the toppings. Reload the page to retry.");
  switch (s.topping) {
    case "Cherry":
      button("cherry", "Cherry", c.accent, from("cherry"));
      button("stalk", "Cherry stalk", c.leaf, from("cherry-stem"));
      break;
    case "Whip and cherry": {
      const up = (name: string) => put(take(name, files!.toppers).translate(0, 0, 9.6));
      button("whip", "Whipped cream", c.cream, from("whip"));
      button("cherry", "Cherry", c.accent, up("cherry"));
      button("stalk", "Cherry stalk", c.leaf, up("cherry-stem"));
      break;
    }
    case "Strawberry":
      button("berry", "Strawberry", c.accent, from("strawberry"));
      button("seeds", "Strawberry seeds", c.sprinkle, from("strawberry-seeds"));
      button("stalk", "Strawberry leaves", c.leaf, from("strawberry-leaf"));
      break;
    case "Wafer roll":
      button("wafer", "Wafer roll", c.wafer, from("wafer"));
      button("spiral", "Wafer stripe", c.trim, from("wafer-stripe"));
      break;
    case "Chocolate flake": button("flake", "Chocolate flake", c.trim, from("flake")); break;
    case "Cookie":
      button("cookie", "Cookie", c.trim, from("cookie"));
      button("filling", "Cookie cream", c.cream, from("cookie-cream"));
  }

  /* face: on a scoop, or on the cone under piped ice cream */
  const faceAt = spot.face;
  if (s.face !== "None") {
    if (faceAt) {
      const [cx, mid, size] = faceAt;
      // Turn the front of the ice cream upwards to look up its depth.
      const front = crownHeight(bare.map(g => g.clone().rotateX(-Math.PI / 2)), 0);
      const depth = (u: number, v: number) => Math.max(...[[0, 0], [.7, 0], [-.7, 0], [0, .7], [0, -.7]].map(([p, q]) => front(u + p, v + q)));
      drawFace(s.face, c, button, (u, v) => {
        const h = mid + lift + v, px = cx + u, out = depth(px, h);
        return { at: [px, -out + .15, h], yaw: Math.atan2(depth(px - 1.5, h) - depth(px + 1.5, h), 3) * .8,
          tilt: THREE.MathUtils.clamp(Math.atan2(depth(px, h - 1.5) - depth(px, h + 1.5), 3), -.3, .9) };
      }, size);
    } else drawFace(s.face, c, base, wallSkin(wall, s.cone === "Waffle bowl" ? H * .52 : (deck + H) / 2 + (s.cone === "Cake cone" ? .8 : -1.5)), s.cone === "Cake cone" ? .82 : 1);
  }

  if (s.jimmies) {
    const blocked = s.topping === "None" ? 0 : s.topping === "Whip and cherry" ? 8.5 : s.topping === "Cookie" ? 7 : 5.4;
    const clear = (u: number, v: number, w: number) => Math.hypot(u - x, v - y) > blocked
      && !(faceAt && s.face !== "None" && v < 0 && Math.abs(u - faceAt[0]) < 11 * faceAt[2] && w < faceAt[1] + lift + 5.5 * faceAt[2]);
    const [red, gold] = sprinkles(s.jimmies, height, clear, Math.max(9, spot.limit + lift, over ? 0 : reach + 1.2), spot.spread);
    button("sprinkles", "Sprinkles", c.accent, ...red);
    button("sprinkles2", "More sprinkles", c.sprinkle, ...gold);
  }
  return parts;
}

/** Dropped on the floor: the cone is the button and the scoop is the base. */
function melted(d: Design, base: Paint, button: Paint, frame: ConeFrame, bore: number, reach: number, wall: (z: number, a: number) => number) {
  const { colors: c, sculpt: s } = d;
  const { R, H } = frame;
  /* the puddle keeps clear of the bore and rests flat on the bed */
  const edge = (a: number) => R * (1.2 + .062 * Math.sin(3 * a + .7) + .05 * Math.sin(5 * a + 2.1) + .028 * Math.sin(8 * a + .4));
  const steps = 26;
  base("puddle", "Melted puddle", c.shell, mould(Array.from({ length: steps + 3 }, (_, i): XY => [i, 0]), 288, (i, _z, a): XY => {
    const inner = bore + 1.1, out = edge(a), skirt = R + .6;
    if (i === 0) return [inner, 0];
    if (i === steps + 2) return [inner, 6];
    // Round lip on the bed, then a slope climbing back into the scoop.
    const t = (i - 1) / steps, lip = 1.75;
    if (t < .5) {
      const q = t * Math.PI - Math.PI / 2;
      return [out - lip + lip * Math.cos(q), Math.max(0, lip + lip * Math.sin(q)) * .98];
    }
    const q = (t - .5) * 2;
    return [lerp(out - lip, skirt - .9, q), lip * .98 + (4.6 + .5 * Math.sin(4 * a)) * q ** 2.6];
  }));
  drawFace(s.face, c, base, wallSkin(wall, H * .56), 1);

  /* the cone, mouth down */
  const pointed = s.cone === "Waffle cone" || s.cone === "Sugar cone";
  const cone: ConeFrame = pointed ? { R: 16.6, H: 41, deck: 27, waist: 11.6, base: 23 }
    : s.cone === "Waffle bowl" ? { R: 15.6, H: 21, deck: 12, waist: 13, base: 6 }
    : { R: 16.6, H: 31, deck: 20.5, waist: 12.6, base: 12 };
  const lean = s.lean * Math.PI / 180, cos = Math.cos(lean), sin = Math.sin(lean);
  // Lift the leaning rim clear of the button and fill the wedge beneath it.
  const raise = 18.4 * sin + .2, n = Math.ceil(cone.H / .36), around = 224;
  const xyz: number[] = [], index: number[] = [];
  const ring = (f: (a: number) => XYZ) => { for (let i = 0; i < around; i++) xyz.push(...f(tau * i / around)); };
  const place = (r: number, a: number, z: number): XYZ => {
    const u = r * Math.cos(a), v = r * Math.sin(a);
    return [u * cos + z * sin, v, raise - u * sin + z * cos];
  };
  ring(a => [15.4 * Math.cos(a), 15.4 * Math.sin(a), 0]);
  for (let j = 0; j <= n; j++) {
    const z = cone.H * j / n;
    // Soften the last half millimetre at the small end.
    const soft = .8 - Math.sqrt(Math.max(0, .64 - Math.max(0, z - cone.H + .8) ** 2));
    ring(a => place(coneRadius(s.cone, cone, cone.H - z, -a) - soft, a, z));
  }
  const last = n + 1;
  for (let j = 0; j < last; j++) for (let i = 0; i < around; i++) {
    const p = j * around + i, q = j * around + (i + 1) % around;
    index.push(p, q, q + around, p, q + around, p + around);
  }
  xyz.push(0, 0, 0, ...place(0, 0, cone.H));
  const foot = (last + 1) * around, tip = foot + 1;
  for (let i = 0; i < around; i++) {
    const j = (i + 1) % around;
    index.push(foot, j, i, tip, last * around + i, last * around + j);
  }
  // Everything still inside the scoop on a full press must clear its wall.
  for (let i = 0; i < xyz.length; i += 3) {
    const r = Math.hypot(xyz[i], xyz[i + 1]);
    if (xyz[i + 2] < reach && r > 19.7) { xyz[i] *= 19.7 / r; xyz[i + 1] *= 19.7 / r; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  button("crown", "Upside-down cone", c.lid, g);
}
