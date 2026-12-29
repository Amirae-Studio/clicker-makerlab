import * as THREE from "three";
import type { Part } from "./build";
import type { Design } from "./types";
import { bounds, circle, extrude, fromPoints, mergeSimple, subtract, type Paths } from "./geom";
import { drawFace, wobble, type Paint, type Skin } from "./iceCream";
import { bead, crumbs, mould, tau, turned, type XY } from "./sculptPrimitives";

type Mesh = THREE.BufferGeometry;
const { lerp, smoothstep, clamp } = THREE.MathUtils;
const wave = (n: number, f: (t: number) => XY): XY[] => Array.from({ length: n + 1 }, (_, i) => f(i / n));
/** The front of the burger, where the face is. */
const FRONT = -Math.PI / 2;
/** Signed angle from b to a. */
const turnTo = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** Where the layers meet, in mm. The top bun, cheese and patty form one hollow
 * button. It slides down around the upper slices and lands on the lower ones.
 *
 *   crown   bun with a core that runs in the bore
 *   patty   hangs outside the rim, down to `hem`
 *   band    the upper slices, nearly as wide as the patty that closes over them
 *   slab    the lower slices, their top at `rest`
 *   bun     covers the shell */
export interface BurgerFrame { R: number; H: number; bore: number; hem: number; travel: number; gap: number }

export function burgerStack({ R, H, bore, hem, travel, gap }: BurgerFrame) {
  // Shapes follow the size. The switch and its travel do not.
  const grow = Math.max(1, bore / 16.8);
  // A thin sleeve is left of the shell where the patty passes it.
  const sleeve = bore + 1.2, band = sleeve + .3 + 1.1 * grow;
  // The core guides the button. The patty only has to miss what it passes.
  const inner = band + gap + .12, hollow = sleeve + gap + .2;
  const outer = Math.max(inner + 2.4 * grow, R + 1.6), u = outer / 22.2;
  const rest = hem - travel - .2;
  const ceiling = H + travel + .3;
  // The band reaches just into the patty at rest, so nothing shows behind it.
  const bandTop = hem + .35, step = bandTop + travel + .3;
  return {
    sleeve, band, inner, hollow, outer, rest, ceiling, u, bandTop, step,
    slab: rest - 2.8, bunTop: rest - 5.1,
    /** The top of the patty. The groove above the rim has to end inside the bun. */
    meat: Math.max(hem + 6.6 + 2.6 * Math.max(0, u - 1), step + inner - hollow + .3, ceiling - 4.1),
  };
}

/** The shell is hidden by its layers. Beside the patty only a sleeve remains. */
export function burgerWall(frame: BurgerFrame) {
  const { sleeve, rest } = burgerStack(frame);
  return (x: number, y: number, z: number) => (sleeve - Math.hypot(x, y)) * smoothstep(z, rest - 1.6, rest - .1);
}

/** The outline of `n` round slices laid in a ring, as a radius by angle. It
 * runs from `most` in the middle of a slice to `least` where two meet. */
function slicesRound(n: number, most: number, least: number, turn: number) {
  const reach = (e: number, phi: number) => e * Math.cos(phi) + Math.sqrt(Math.max(0, (most - e) ** 2 - (e * Math.sin(phi)) ** 2));
  let low = 0, high = most * .6;
  for (let i = 0; i < 30; i++) {
    const e = (low + high) / 2;
    if (reach(e, Math.PI / n) > least) low = e; else high = e;
  }
  const pitch = tau / n;
  return (a: number) => reach(low, Math.abs((((a - turn) % pitch) + 1.5 * pitch) % pitch - pitch / 2));
}

/** Radius and height of the top bun from its widest line, 0, to its peak, 1.
 * Below that it rolls in to rest on the cheese. */
function bunShape(base: number, radius: number, u: number) {
  const equator = base + 3.4 * u, rise = 12.7 * u, roll = 1.35 * u;
  return {
    equator, rise,
    at: (t: number): XY => [radius * Math.cos(t * Math.PI / 2), equator + rise * Math.sin(t * Math.PI / 2)],
    tuck: (t: number): XY => [radius - roll * (1 - Math.sin(t * Math.PI / 2)), equator - (equator - base) * Math.cos(t * Math.PI / 2)],
    radius: (z: number) => z >= equator ? radius * Math.sqrt(Math.max(0, 1 - ((z - equator) / rise) ** 2))
      : radius - roll * (1 - Math.sqrt(Math.max(0, 1 - ((equator - z) / (equator - base)) ** 2))),
  };
}

/** A plump teardrop of sesame, long side along X, lying on the XY plane. */
function seed(k: number) {
  const g = bead([0, 0, 0], [1.36 * k, .98 * k, .72 * k]);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * (1 - .24 * p.getX(i) / (1.36 * k)));
  g.computeVertexNormals();
  return g;
}

/** One leaf all the way round, ruffled towards its edge. It ducks under
 * whatever lies at the angles in `dips`. */
function lettuceLeaf(from: number, edge: number, mid: number, limit: number, u: number, dips: number[]) {
  const rows = 12, folds = 17, samples = folds * 28;
  const at = (t: number, a: number) => {
    // Uneven folds. Each leans over the next one, so the edge doubles back.
    const phase = folds * a + 1.3 * Math.sin(3 * a + .6) + .9 * Math.sin(5 * a + 2);
    const size = 1 + .28 * Math.sin(4 * a + 1.3) + .15 * Math.sin(7 * a);
    const dip = dips.reduce((sum, b) => sum + Math.exp(-((turnTo(a, b) * edge / (5 * u)) ** 4)), 0);
    const frill = t ** 1.5 * size * u * (1 - .55 * dip);
    const lean = -.62 * frill * Math.sin(2 * phase);
    const flare = .5 * Math.sin(2 * a + 1.9) + .35 * Math.sin(3 * a + .4) - 1.5 * dip;
    const r = lerp(from, edge + flare * u, t) + .5 * frill * Math.cos(phase + .8);
    const z = mid + .5 * t + 1.2 * frill * Math.sin(phase) + t * (.5 * Math.sin(2 * a + .4) - 1.3 * dip) * Math.min(1.3, u);
    return new THREE.Vector3(r * Math.cos(a + lean / edge), r * Math.sin(a + lean / edge), z);
  };
  const leaf = mould(Array.from({ length: 2 * rows }, (_, i): XY => [i + 1, 0]), samples);
  const p = leaf.attributes.position, e = .004;
  for (let v = 0; v < p.count; v++) {
    const i = v % (2 * rows), a = Math.floor(v / (2 * rows)) * tau / samples;
    const under = i < rows, t = Math.sin((under ? i : 2 * rows - 1 - i) / (rows - 1) * Math.PI / 2);
    const here = at(t, a), out = at(Math.min(1, t + e), a).sub(at(Math.max(0, t - e), a));
    const normal = out.cross(at(t, a + e).sub(at(t, a - e))).normalize();
    // Thick at the root and thinner at the edge, which is rounded off.
    const thick = lerp(1.15, .55, t ** .6) * Math.sqrt(Math.max(.02, 1 - Math.max(0, (t - .93) / .07) ** 2));
    here.addScaledVector(normal, under ? -thick : thick);
    p.setXYZ(v, here.x, here.y, Math.min(limit - (under ? .5 : 0), here.z));
  }
  leaf.computeVertexNormals();
  return leaf;
}

export function sculptBurger(lid: Paths, top: number, frame: BurgerFrame, d: Design) {
  const { colors: c, sculpt: s } = d;
  const parts: Part[] = [];
  const push = (stage: Part["stage"]): Paint => (key, name, color, ...pieces) => {
    if (pieces.length) parts.push({ key: "sculpt-" + key, name, color, geo: mergeSimple(pieces), stage, print: true });
  };
  const base = push("shell"), button = push("lid");
  const { R, bore, hem } = frame;
  const { band, inner, hollow, outer, rest, ceiling, u, bandTop, step, slab, bunTop, meat, sleeve } = burgerStack(frame);

  /* ---------- fixed: bottom bun, lettuce and slices ---------- */
  // Without lettuce the bun comes up to meet the slices.
  const foot = R - .9, crust = s.lettuce ? bunTop : slab + .2, belly = .47 * crust, wide = .96 * outer;
  base("heel", "Bottom bun", c.shell, mould([
    [foot, 0], ...wave(20, t => {
      const q = t * Math.PI / 2;
      return [wide - 2 * (1 - Math.sin(q)) ** 1.25, belly * (1 - Math.cos(q))];
    }), ...wave(16, t => {
      const q = t * Math.PI / 2;
      return [wide - 1.9 * (1 - Math.cos(q)) ** 1.1, lerp(belly, crust, Math.sin(q))];
    }).slice(1), [foot, crust]], 192));

  const pickles = s.pickles ? [FRONT + .1, -FRONT - .22] : [];
  if (s.lettuce) base("lettuce", "Lettuce", c.leaf,
    lettuceLeaf(Math.min(wide - 2.6, R + .1), outer + .75 * u, bunTop + .75, rest - .12, u, pickles));

  const kind = s.slices, count = kind === "Pickle" ? 6 : kind === "Onion" ? 3 : 4;
  const ruffle = (a: number) => kind === "Pickle" ? .17 * Math.cos(66 * a) : kind === "Tomato" ? .1 * Math.cos(9 * a + .5) : 0;
  const lower = slicesRound(count, outer * .968, Math.max(outer * .865, sleeve + 1), FRONT + Math.PI / count);
  // The upper slices lie across the gaps between the lower ones.
  const upper = slicesRound(count, band - .18, sleeve + .5, FRONT);
  const side = (low: number, high: number, round: number) => [
    ...wave(6, t => [-round * (1 - Math.sin(t * Math.PI / 2)), low + round * (1 - Math.cos(t * Math.PI / 2))]),
    ...wave(6, t => [-round * (1 - Math.cos(t * Math.PI / 2)), high - round * (1 - Math.sin(t * Math.PI / 2))]),
  ] as XY[];
  // Sections hold the distance to the outline, which turns with the angle.
  const back = bore + .55, ring = [side(slab, rest, .55), side(rest + .02, bandTop, .5)];
  const first = ring[0].length;
  const slices = [[-1e3, slab] as XY, ...ring[0], ...ring[1], [-1e3, bandTop] as XY];
  let row = 0;
  base("slices", kind === "Pickle" ? "Pickles" : kind, c.wafer, mould(slices, 420, (r, z, a): XY => {
    const i = row++ % slices.length;
    if (r < -100) return [back, z];
    return [(i <= first ? lower(a) : upper(a)) + r + ruffle(a), z];
  }));

  if (s.pickles) {
    // Two crinkled pickles peek out where the slices meet.
    const reach = 5 * Math.min(1.5, u), shift = outer + 1 * u - reach;
    base("pickles", "Pickle slices", c.sprinkle, ...pickles.map(a => {
      const x = shift * Math.cos(a), y = shift * Math.sin(a);
      const disc = fromPoints([Array.from({ length: 144 }, (_, i): XY => {
        const q = i * tau / 144, r = reach + .13 * Math.cos(18 * q);
        return [x + r * Math.cos(q), y + r * Math.sin(q)];
      })]);
      return extrude(subtract(disc, circle(0, 0, bore + .7, 160)), 2.2, slab - (s.lettuce ? 2.05 : 1.3), .5)!;
    }));
  }

  /* ---------- moving: patty, cheese and top bun ---------- */
  const height = meat - hem, waist = hem + .4 * height;
  // The shoulder is a quarter of an ellipse from the side to the flat top.
  const flat = outer - 5 * u, rise = meat - waist;
  const shoulder = (q: number): XY => [flat + (outer - flat) * Math.cos(q) ** .85, waist + rise * Math.sin(q)];
  const chicken = s.patty === "Chicken", grit = s.patty === "Veggie" ? .55 : chicken ? 1.15 : .85;
  const fine = (chicken ? .5 : .6) / Math.sqrt(Math.max(1, u));
  const grain = (r: number, a: number, z: number) => {
    const x = r * Math.cos(a), y = r * Math.sin(a);
    return .32 * wobble(x * .22, y * .22, z * .3) + .16 * Math.cos(23 * a + 2 * Math.sin(3 * a))
      + grit * (.85 * crumbs(x * fine, y * fine, z * fine * 1.1) + .3 * crumbs(x * fine * 1.9 + 40, y * fine * 1.9, z * fine * 1.9) - .5);
  };
  const meatSide: XY[] = [...wave(12, t => [outer - 1.05 * (1 - t) ** 2.2, lerp(hem, waist, t)]), ...wave(24, t => shoulder(t * Math.PI / 2)).slice(1)];
  button("patty", s.patty === "Beef" ? "Beef patty" : s.patty + " patty", c.trim, mould([
    [inner, hem], ...meatSide.filter(([r]) => r > hollow + .4), [hollow, meat], [hollow, step + inner - hollow], [inner, step]], 460, (r, z, a): XY => {
    if (r < hollow + .3 || (r === inner && (z === hem || z === step))) return [r, z];
    // Flat on the print bed, and where the cheese or bun lies on it.
    const free = smoothstep(z, hem - .1, hem + .9), lump = grain(r, a, z);
    const up = clamp((z - waist) / rise, 0, 1) ** 2;
    return [Math.max(z < step ? inner + 1 : hollow + .5, r + free * lump * (1 - .75 * up)), Math.min(meat + .3, z + free * lump * up * .6)];
  }));

  if (s.cheese) {
    // A square slice, its corners to the front, back and sides. It follows the
    // patty over the shoulder, and what is left at a corner hangs down.
    const steps = 60, track: { at: XY; out: XY; run: number }[] = [];
    let run = hollow;
    for (let i = 0; i <= steps; i++) {
      const q = Math.PI / 2 * (1 - i / steps), at = shoulder(q);
      if (at[0] < hollow) continue;
      const last = track.at(-1);
      if (last) run += Math.hypot(at[0] - last.at[0], at[1] - last.at[1]);
      const tip = 1 - (1 - i / steps) ** 1.4;
      track.push({ at, out: [Math.sin(tip * Math.PI / 2), Math.cos(tip * Math.PI / 2)], run });
    }
    const end = track.at(-1)!.run;
    const follow = (distance: number): { at: XY; out: XY } => {
      if (distance >= end) return { at: [outer + .32 * (distance - end), waist - (distance - end) * .95], out: [.95, .3] };
      let i = 1;
      while (i < track.length - 1 && track[i].run < distance) i++;
      const p = track[i - 1], n = track[i], t = clamp((distance - p.run) / (n.run - p.run), 0, 1);
      return { at: [lerp(p.at[0], n.at[0], t), lerp(p.at[1], n.at[1], t)], out: [lerp(p.out[0], n.out[0], t), lerp(p.out[1], n.out[1], t)] };
    };
    const lowest = end + (waist - hem - .95) / .95;
    const cut = (a: number) => {
      // 0 at a corner and 1 halfway to the next.
      const q = turnTo(4 * (a - FRONT - .1), 0) / Math.PI, away = Math.sqrt(q * q + .0004);
      // The middle of a side only just covers the edge of the patty. A corner
      // hangs in a rounded point, with a shorter run of melt on either side.
      const corner = .42 * (1 - Math.min(1, away)) ** 1.5 + .58 * Math.exp(-((away / .17) ** 2));
      const place = .5 + .05 * Math.sin(5 * a + q), melt = Math.exp(-(((away - place) / .12) ** 2));
      const short = outer - .9 * u;
      return { stop: Math.min(lowest, lerp(short, lowest, corner) + (2.3 + .9 * Math.sin(3 * a + 5 * q)) * u * melt), swell: Math.max(melt, corner ** 2) };
    };
    const along = 20, tip = 6, total = 2 * along + tip, thick = 1.1;
    let n = 0;
    button("cheese", "Cheese", c.extra, mould(Array.from({ length: total }, (_, i): XY => [i, 0]), 480, (_r, _z, a): XY => {
      const i = n++ % total, { stop, swell } = cut(a);
      // The edge swells a little, as melted cheese does. Measured from the
      // edge, so the top stays level where a long corner starts.
      const left = (t: number) => (1 - t) * (stop - hollow);
      const lift = (t: number) => thick + (.12 + .4 * swell) * smoothstep(-left(t), -2.4, -.2);
      const bed = (t: number) => lerp(-.55, .02, smoothstep(-left(t), -2.6, 0));
      const ripple = .16 * Math.sin(9 * a + 1);
      const place = (t: number, up: number): XY => {
        const { at, out } = follow(lerp(hollow, stop, t)), h = up + ripple * smoothstep(-left(t), -3, 0);
        return [at[0] + out[0] * h, at[1] + out[1] * h];
      };
      if (i < along) return place(i / (along - 1), bed(i / (along - 1)));
      if (i >= along + tip) return place((total - 1 - i) / (along - 1), lift((total - 1 - i) / (along - 1)));
      const q = (i - along + 1) / (tip + 1) * Math.PI, { at, out } = follow(stop);
      const h = lift(1), m = (h + .02) / 2, half = (h - .02) / 2;
      const o = m + ripple - half * Math.cos(q), f = half * Math.sin(q);
      return [at[0] + out[0] * o + out[1] * f * .9, at[1] + out[1] * o - out[0] * f];
    }));
  }

  const radius = .932 * outer, sit = meat + (s.cheese ? .6 : -.1);
  const bun = bunShape(sit, radius, u);
  const core = bounds(lid)!.w / 2 - .04, middle = (core + hollow) / 2;
  button("crown", "Top bun", c.lid, turned([
    [0, top - .3], [core, top - .3], [core, ceiling], [middle, ceiling + (hollow - core) / 2], [hollow, ceiling],
    [hollow, meat - .3], [hollow + .6, meat - .3], [hollow + .6, sit],
    ...wave(14, bun.tuck), ...wave(56, bun.at).slice(1, -1), [0, bun.equator + bun.rise]], 224));

  /* ---------- face and sesame ---------- */
  const eyes = bun.equator + .9 * u, size = 1.24 * u;
  const skin: Skin = (x, v) => {
    const z = eyes + v, r = bun.radius(z), a = x / r, e = .3;
    return {
      at: [r * Math.sin(a), -r * Math.cos(a), z], yaw: a,
      tilt: clamp(Math.atan2(bun.radius(z - e) - bun.radius(z + e), 2 * e), -.3, .9),
    };
  };
  drawFace(s.face, c, (key, ...rest) => { if (key !== "blush" || s.cheeks || s.face === "Silly") button(key, ...rest); }, skin, size,
    { eye: 1.24, lift: 1.9 });

  const seeds: Mesh[] = [];
  const clear = s.face === "None" ? -Infinity : eyes + (s.face === "Sad" || s.face === "Grumpy" ? 6.4 : 4.6) * u;
  // A sunflower spiral, nudged so that it looks sprinkled. Even steps in
  // height spread it evenly over the dome. The face keeps its space, so the
  // spiral gets a few more turns to reach the number asked for.
  const total = Math.max(1, Math.round(s.seeds * (s.face === "None" ? 1.02 : 1.12)));
  for (let i = 0, tries = 0; i < s.seeds && tries < total; tries++) {
    const t = 1 - (tries + .4 + .3 * Math.sin(tries * 7.7)) / total * .62, a = tries * 2.399963 + .5 + .16 * Math.sin(tries * 3.3);
    const q = Math.asin(t) / (Math.PI / 2), [r, z] = bun.at(q);
    const at = new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), z);
    if (z < clear && at.y < -.25 * radius) continue;
    if (seeds.some(g => (g.userData.at as THREE.Vector3).distanceTo(at) < 2.9 * u)) continue;
    const [r0, z0] = bun.at(Math.max(0, q - .01)), [r1, z1] = bun.at(Math.min(1, q + .01));
    const g = seed(u * (1 + .06 * Math.sin(tries * 4.3)));
    // Point down the slope, give or take a little.
    g.rotateZ(.7 * Math.sin(tries * 5.1)).rotateY(Math.atan2(z0 - z1, r0 - r1) * -1).rotateZ(a).translate(at.x, at.y, at.z);
    g.userData.at = at;
    seeds.push(g);
    i++;
  }
  button("seeds", "Sesame seeds", c.cream, ...seeds);
  return parts;
}
