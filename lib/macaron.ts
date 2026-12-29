import * as THREE from "three";
import type { Part } from "./build";
import type { Design } from "./types";
import { bounds, circle, deepestPoint, edgeDist, mergeSimple, offset, resample, scale, solid, toPts, translate, type Paths } from "./geom";
import { drawFace, wobble, type Paint, type Skin } from "./iceCream";
import { bead, contour, cord, crumbs, mould, tau, turned, type XY, type XYZ } from "./sculptPrimitives";
import type { SculptOptions } from "./starters";

type Mesh = THREE.BufferGeometry;
type Round = (a: number) => number;
const { lerp, smoothstep, clamp } = THREE.MathUtils;
/** Repeatable random numbers from 0 to 1. */
const dice = (seed: number) => () => {
  seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0;
  return ((seed ^ (seed >>> 12)) >>> 0) / 4294967296;
};

/** Where the layers meet, in mm. The upper biscuit is a hollow button. It
 * slides down around a filling that is nearly as wide, so no neck shows.
 *
 *   crown    upper biscuit, its foot down to `hem`, with a core in the bore
 *   filling  fixed, up to `band` so that it already reaches into the biscuit
 *   biscuit  lower one, up to `rest`. It covers the shell */
export interface MacaronFrame { R: number; H: number; bore: number; hem: number; travel: number; gap: number }

/** How far the shell stands above the hem. The core slides in it. */
export const MACARON_RIM = 2.6;
/** A heart needs more room around the bore, so its bore is smaller. */
export const macaronBore = (s: SculptOptions) => s.biscuit === "Heart" ? .87 : 1;

export function macaronStack({ R, H, bore, hem, travel, gap }: MacaronFrame, s: SculptOptions) {
  const sleeve = bore + 1.2, grow = Math.max(1, bore / 16.8);
  // The foot around the filling, thick enough to stay strong under its pores.
  const foot = 2.55 * Math.sqrt(grow), wide = Math.max(1.43 * bore, R + 1.5);
  return {
    sleeve, foot, wide, u: wide / 24, hang: foot + gap + .1,
    rest: hem - clamp(s.filling, travel + .25, 8), band: hem + 1.1,
    ceiling: H + travel + .3,
  };
}

/** Only a sleeve is left of the shell. The biscuit and filling cover it. */
export const macaronWall = (frame: MacaronFrame) => (x: number, y: number) => frame.bore + 1.2 - Math.hypot(x, y);

/** The widest line of a biscuit, seen from above and centred on the switch. */
export function macaronOutline(frame: MacaronFrame, s: SculptOptions): Paths {
  const { wide, sleeve, hang } = macaronStack(frame, s);
  if (s.biscuit !== "Heart") return circle(0, 0, wide, 240);
  const half: XY[] = [[-5.4, 16.9], [-11.8, 17.1], [-17.7, 13.2], [-19.7, 6], [-17.7, -2.4], [-11.4, -10.8], [-4.6, -16.7]];
  const drawn = contour([[0, 13.9], ...half, [0, -18.4], ...half.map(([x, y]): XY => [-x, y]).reverse()]);
  // Round off the tip and the notch, as batter would.
  const soft = solid(offset(offset(offset(drawn, -5), 8), -3));
  const [, y] = deepestPoint(soft), k = (sleeve + 1.5 + hang) / Math.abs(edgeDist(soft, 0, y));
  return scale(translate(soft, 0, -y), k);
}

/** A star-shaped outline as a radius by angle. */
function polar(outline: Paths): Round {
  const n = 1440, table = new Float32Array(n + 1).fill(-1), p = resample(outline[0], .12, 4000);
  const turns = p.map(([x, y]) => (Math.atan2(y, x) / tau + 1) % 1 * n), reach = p.map(([x, y]) => Math.hypot(x, y));
  for (let i = 0; i < p.length; i++) {
    const j = (i + 1) % p.length, from = turns[i];
    let to = turns[j];
    if (to - from > n / 2) to -= n; else if (from - to > n / 2) to += n;
    for (let k = Math.ceil(Math.min(from, to)); k <= Math.max(from, to); k++)
      table[(k % n + n) % n] = lerp(reach[i], reach[j], to === from ? 0 : (k - from) / (to - from));
  }
  table[n] = table[0];
  return a => {
    const t = ((a / tau) % 1 + 1) % 1 * n, i = Math.floor(t);
    return lerp(table[i], table[Math.min(n, i + 1)], t - i);
  };
}

/** Sweep a section whose points depend on the angle. Points on the axis meet
 * in one, so the triangles between them are left out. */
function spin(rows: number, samples: number, at: (i: number, a: number) => XY) {
  const g = mould(Array.from({ length: rows }, (_, i): XY => [i, 0]), samples, (i, _z, a) => at(i, a));
  const p = g.attributes.position, normal = g.attributes.normal, pole = (i: number) => Math.hypot(p.getX(i), p.getY(i)) < 1e-6;
  const kept: number[] = [], index = g.index!.array;
  for (let i = 0; i < index.length; i += 3) {
    const t = [index[i], index[i + 1], index[i + 2]];
    if (t.filter(pole).length < 2) kept.push(...t);
  }
  g.setIndex(kept);
  for (let i = 0; i < p.count; i++) if (pole(i)) normal.setXYZ(i, 0, 0, normal.getZ(i) < 0 ? -1 : 1);
  return g;
}

/** Baked foam: rounded crumbs with torn pockets between them, about -1.2 to .7. */
function foam(x: number, y: number, z: number) {
  const lump = crumbs(x * .58, y * .58, z * .72), fine = crumbs(x * 1.3 + 30, y * 1.3, z * 1.5);
  const hole = crumbs(x * .5 + 9, y * .5 + 5, z * .85 + 3, .45);
  return .95 * lump + .38 * fine - .5 - 1.1 * smoothstep(hole, .45, .7);
}

/** The matte top: faint swells and a few pinholes left by bubbles. */
const skinOf = (x: number, y: number, z: number) => .16 * wobble(x * .16, y * .16, z * .16) + .035 * wobble(x * .7, y * .7, z * .7)
  - .17 * smoothstep(crumbs(x * .37 + 7, y * .37, z * .37, .83), .83, .9) + .06 * smoothstep(crumbs(x * .5, y * .5 + 4, z * .5, .6), .6, .9);

/** How round the dome is. Above 2 it is flat on top, with a full shoulder. */
const FULL = 2.45;
const domeAt = (s: number) => Math.max(0, 1 - Math.min(1, s) ** FULL) ** (1 / FULL);

/** A line of icing laid over a surface. Both ends are round. */
function icing(path: XY[], width: (i: number, n: number) => number, up: (x: number, y: number) => number) {
  const sides = 16, n = path.length, e = .25;
  const points = path.map(([x, y]) => new THREE.Vector3(x, y, up(x, y)));
  const run = [0];
  for (let i = 1; i < n; i++) run.push(run[i - 1] + points[i].distanceTo(points[i - 1]));
  const xyz: number[] = [], index: number[] = [];
  points.forEach((p, i) => {
    const along = points[Math.min(n - 1, i + 1)].clone().sub(points[Math.max(0, i - 1)]).normalize();
    const normal = new THREE.Vector3(up(p.x - e, p.y) - up(p.x + e, p.y), up(p.x, p.y - e) - up(p.x, p.y + e), 2 * e).normalize();
    const side = normal.clone().cross(along).normalize(), w = width(i, n);
    const end = Math.min(1, Math.min(run[i], run[n - 1] - run[i]) / w + .02), r = w * Math.sqrt(1 - (1 - end) ** 2);
    normal.copy(along).cross(side);
    for (let j = 0; j < sides; j++) {
      const q = tau * j / sides;
      const v = p.clone().addScaledVector(side, r * Math.cos(q)).addScaledVector(normal, r * (.78 * Math.sin(q) + .18));
      xyz.push(...v.toArray());
      const a = i * sides + j, b = i * sides + (j + 1) % sides;
      if (i < n - 1) index.push(a, b, b + sides, a, b + sides, a + sides);
      else index.push(a, b, n * sides + 1);
      if (!i) index.push(b, a, n * sides);
    }
  });
  xyz.push(...points[0].toArray(), ...points[n - 1].toArray());
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A smooth line through a few points, in steps of about .3 mm. */
function through(points: XY[]) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, "centripetal");
  const length = curve.getLength(), at: number[] = [], near = Math.min(1.4, length / 3);
  // Closer together at both ends, which are rounded off.
  for (let x = 0; x < near; x += .1) at.push(x);
  for (let x = near; x < length - near; x += .3) at.push(x);
  for (let x = near; x > 0; x -= .1) at.push(length - x);
  return [...at, length].map((x): XY => { const p = curve.getPointAt(Math.min(1, x / length)); return [p.x, p.y]; });
}

/** Moves the points of a small ball. Its poles are single points. */
function ball(columns: number, rows: number, move: (v: THREE.Vector3) => THREE.Vector3) {
  const g = new THREE.SphereGeometry(1, columns, rows), p = g.attributes.position, seen = new Map<string, THREE.Vector3>();
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i), id = v.toArray().map(q => Math.round(q * 1e4)).join();
    if (!seen.has(id)) seen.set(id, move(v.clone()));
    p.setXYZ(i, ...seen.get(id)!.toArray());
  }
  g.computeVertexNormals();
  return g;
}

/** A raspberry with its beads in rows, turned a little so none look alike. */
function raspberry(r: number, turn: number) {
  const seeds = Array.from({ length: 34 }, (_, i) => {
    const z = 1 - (i + .5) / 17, a = i * 2.399963 + turn, q = Math.sqrt(1 - z * z);
    return new THREE.Vector3(q * Math.cos(a), q * Math.sin(a), z);
  });
  return ball(30, 20, v => {
    const near = Math.min(...seeds.map(s => s.distanceTo(v)));
    return v.multiplyScalar(r * (.8 + .2 * Math.sqrt(Math.max(0, 1 - (near / .34) ** 2))));
  });
}

export function sculptMacaron(lid: Paths, top: number, frame: MacaronFrame, d: Design) {
  const { colors: c, sculpt: s } = d;
  const parts: Part[] = [];
  const push = (stage: Part["stage"]): Paint => (key, name, color, ...pieces) => {
    if (pieces.length) parts.push({ key: "sculpt-" + key, name, color, geo: mergeSimple(pieces), stage, print: true });
  };
  const base = push("shell"), button = push("lid");
  const { hem, travel, gap } = frame;
  const { sleeve, foot, wide, u, hang, rest, band, ceiling } = macaronStack(frame, s);
  const shape = macaronOutline(frame, s), heart = s.biscuit === "Heart";
  const outer = heart ? polar(shape) : () => wide;
  const inner = heart ? polar(solid(offset(shape, -foot))) : () => wide - foot;
  const fillShape = heart ? solid(offset(shape, -hang)) : circle(0, 0, wide - hang, 240), fill = heart ? polar(fillShape) : () => wide - hang;
  const samples = Math.round(clamp(bounds(shape)!.w * Math.PI / .27, 480, 900));
  const mean = Array.from({ length: 90 }, (_, i) => outer(i * tau / 90)).reduce((a, b) => a + b) / 90;

  /* ---------- the two biscuits ---------- */
  const footH = 2.9 * Math.sqrt(u), lip = .6 * Math.sqrt(u);
  const equator = hem + footH + lip, core = bounds(lid)!.w / 2 - .04;
  // Rise far enough to cover the groove and a taller button.
  const over = Math.max(ceiling + 2, top + 1.1);
  let rise = 8.1 * u;
  for (let i = 0; i < 72; i++) rise = Math.max(rise, (over - equator) / domeAt((sleeve + .4) / outer(i * tau / 72)));
  // A heart eases into a round middle, so its folds fade towards the top.
  const across = (t: number, a: number) => t * lerp(outer(a) - .12, mean, heart ? (1 - t) ** 1.7 : 0);
  const height = (x: number, y: number) => {
    const r = Math.hypot(x, y), a = Math.atan2(y, x);
    let t = r / outer(a);
    for (let i = 0; heart && i < 6; i++) t = clamp(t + (r - across(t, a)) / mean, 0, 1);
    return equator + rise * domeAt(t);
  };

  // Rows of the foot run from its flat face, 0, to where the dome tucks over it.
  const footRow = (t: number, a: number, phase: number): XY => {
    const r = outer(a), x = r * Math.cos(a) + phase, y = r * Math.sin(a), z = t * footH;
    const free = smoothstep(t, 0, .1) * (1 - .55 * smoothstep(t, .82, 1));
    const ragged = foam(x, y, z + phase) + .3 * wobble(x * .22, y * .22, phase);
    const body = .32 - .62 * (1 - t) ** 5 - .75 * t ** 5;
    return [Math.max(r - foot + 1.05, r + body + .8 * free * ragged), z + .16 * free * wobble(x * 1.1, y * 1.1, z)];
  };
  // The edge of the dome rolls in over the foot. It dips unevenly.
  const lipRow = (t: number, a: number, phase: number): XY => {
    const q = (1 - t) * Math.PI / 2, x = outer(a) * Math.cos(a), y = outer(a) * Math.sin(a);
    return [outer(a) - .12 - .8 * (1 - Math.cos(q)), -(lip + .3 * wobble(x * .5 + phase, y * .5, 1) * Math.sin(q)) * Math.sin(q)];
  };
  const F = 18, L = 5, D = 44, stepAt = (a: number) => Math.max(band + travel + .3, ceiling - (inner(a) - sleeve - gap - .1));
  button("crown", "Upper biscuit", c.lid, spin(7 + F + L + D, samples, (i, a): XY => {
    if (i < 7) {
      const step = stepAt(a), roof = ceiling + .8;
      return ([[0, top - .3], [core, top - .3], [core, ceiling], [core + .8, roof],
        [Math.max(core + .85, inner(a) - (roof - step)), roof], [inner(a), step], [inner(a), hem]] as XY[])[i];
    }
    i -= 7;
    if (i < F) { const [r, z] = footRow(i / (F - 1), a, 0); return [r, hem + Math.max(0, z)]; }
    i -= F;
    if (i < L) { const [r, z] = lipRow(i / L, a, 0); return [r, equator + z]; }
    const q = (i - L) / (D - 1) * Math.PI / 2;
    if (i - L === D - 1) return [0, equator + rise + skinOf(0, 0, equator + rise)];
    const t = Math.cos(q) ** (2 / FULL), r = across(t, a), z = equator + rise * domeAt(t);
    const bump = skinOf(r * Math.cos(a), r * Math.sin(a), z);
    return [r + bump * Math.cos(q), z + bump * Math.sin(q)];
  }));

  // The lower one is the same biscuit upside down, cut flat to stand on.
  const D2 = 26, low = rest - footH - lip;
  const flat = (a: number) => Math.max(.77, (sleeve + .5) / outer(a));
  base("biscuit", "Lower biscuit", c.shell, spin(3 + D2 + L + F, samples, (i, a): XY => {
    if (i === 0) return [sleeve - .6, 0];
    i--;
    if (i < D2) {
      const from = flat(a), deep = low / domeAt(from), q0 = Math.acos(from ** (FULL / 2)), q = q0 * (1 - i / (D2 - 1));
      const t = Math.cos(q) ** (2 / FULL), r = t * (outer(a) - .12), z = i ? low - deep * domeAt(t) : 0;
      const bump = skinOf(r * Math.cos(a) + 50, r * Math.sin(a), z) * smoothstep(z, 0, 1.5);
      return [r + bump * Math.cos(q), Math.max(0, z - bump * Math.sin(q))];
    }
    i -= D2;
    if (i < L) { const [r, z] = lipRow(1 - (i + 1) / L, a, 40); return [r, low - z]; }
    i -= L;
    if (i < F) { const [r, z] = footRow(1 - i / (F - 1), a, 40); return [r, rest - Math.max(0, z)]; }
    return [sleeve - .6, i === F ? rest : rest - .01];
  }));

  /* ---------- filling ---------- */
  const seen = hem - rest, back = sleeve - .5;
  // The upper biscuit lands here. Below it the cream may spread out over the
  // lower one, which hides most of its flat face.
  const landing = hem - travel - .12, ledge = Math.max(0, hang - 1.05 * Math.sqrt(u));
  const spill = (z: number, a: number) => {
    const t = clamp((z - rest) / Math.max(.1, landing - rest), 0, 1);
    return ledge * (.86 + .14 * Math.sin(5 * a + 2 * Math.sin(3 * a))) * (.5 + .5 * Math.cos(Math.PI * t ** 1.4));
  };
  /** A ring of filling. `cut` is how far it stays inside the widest line. */
  const layer = (z0: number, z1: number, rows: number, cut: (t: number, a: number, z: number) => number, wide = true) =>
    spin(rows + 2, 420, (i, a): XY => {
      if (!i || i > rows) return [back, i ? z1 : z0];
      // Closer rows near the bottom, where the cream spreads.
      const t = wide ? ((i - 1) / (rows - 1)) ** 1.5 : (i - 1) / (rows - 1), z = lerp(z0, z1, t);
      return [Math.max(back + .3, fill(a) - Math.max(0, cut(t, a, z)) + (wide ? spill(z, a) : 0)), z];
    });
  // Heights as a share of what shows between the biscuits.
  const part = (z: number) => (z - rest) / seen;
  const squeezed = (z: number, deep: number) => deep * clamp(2 * part(z) - 1, 0, 1) ** 3.5;
  const churned = (a: number, z: number, amount: number) => {
    const x = fill(a) * Math.cos(a), y = fill(a) * Math.sin(a);
    // Long strokes left by the knife, with a few soft lumps.
    return amount * (.5 + .4 * wobble(x * .16, y * .16, z * .8) + .16 * wobble(x * .5, y * .5, z * 1.3) + .2 * Math.sin(9 * a + 3 * Math.sin(4 * a)));
  };
  const floor = rest - .25;
  switch (s.cream) {
    case "Ganache":
      base("filling", "Ganache", c.cream, layer(floor, band, 34, (_t, a, z) => squeezed(z, 1.3) + .16 + .14 * Math.sin(5 * a + .6) * Math.sin(3 * a)));
      break;
    case "Jam": {
      const from = rest + .3 * seen, to = rest + .7 * seen;
      base("filling", "Buttercream", c.cream, layer(floor, band, 40, (_t, a, z) =>
        squeezed(z, .8) + churned(a, z, .4) + 1.3 * smoothstep(z, from - .3, from + .4) * (1 - smoothstep(z, to - .4, to + .3))));
      base("jam", "Jam", c.extra, layer(from - .15, to + .15, 14, (t, a) => {
        const x = fill(a) * Math.cos(a), y = fill(a) * Math.sin(a);
        return 1.25 * Math.abs(2 * t - 1) ** 3 + .3 * crumbs(x * .45, y * .45, t);
      }, false));
      break;
    }
    case "Piped": {
      // Pulled dollops, each one leaning on the next.
      const n = Math.round(bounds(fillShape)!.w * Math.PI / 6.6);
      base("filling", "Piped cream", c.cream, layer(floor, band, 30, (_t, a, z) => {
        const turn = n / 2 * a + 1.5 * (part(z) - .5), lobe = Math.abs(Math.sin(turn));
        return squeezed(z, 1.5) + 2.3 * (1 - lobe ** .7) + .5 * (1 - Math.sin(Math.PI * clamp(part(z), 0, 1))) + .16 * (1 + Math.cos(8 * turn)) * lobe;
      }));
      break;
    }
    case "Raspberries": {
      const r = Math.min(seen, 6.4) / 2, ring = solid(offset(fillShape, -r))[0];
      const length = toPts(ring).reduce((sum, p, i, all) => sum + Math.hypot(p[0] - all[(i + 1) % all.length][0], p[1] - all[(i + 1) % all.length][1]), 0);
      const n = Math.floor(length / (1.9 * r)), spots = resample(ring, length / n / 24, 4000), pitch = spots.length / n;
      base("berries", "Raspberries", c.extra, ...Array.from({ length: n }, (_, i) => {
        const [x, y] = spots[Math.floor(i * pitch)];
        const berry = raspberry(r, i * 1.7).rotateX(.5 * Math.sin(i * 2.6)).translate(x, y, rest + seen / 2), p = berry.attributes.position;
        // Flat at the back, clear of the bore.
        for (let j = 0; j < p.count; j++) {
          const m = Math.max(1, back / Math.hypot(p.getX(j), p.getY(j)));
          p.setXY(j, p.getX(j) * m, p.getY(j) * m);
        }
        return berry;
      }));
      // Cream holds them from behind, and carries the biscuit's foot at the top.
      base("filling", "Buttercream", c.cream, layer(floor, band, 30, (_t, a, z) => 1.3 * r * (1 - smoothstep(z, hem - .5, hem + .1)) * smoothstep(z, rest, rest + .5)
        + .25 * Math.sin(7 * a)));
      break;
    }
    default:
      base("filling", "Buttercream", c.cream, layer(floor, band, 40, (_t, a, z) => squeezed(z, .85) + churned(a, z, .62)));
      if (s.cream === "Confetti") {
        const random = dice(11), dots: Mesh[][] = [[], []], r = .8 * Math.sqrt(u), n = Math.round(wide * 2.5);
        for (let i = 0; i < n; i++) {
          const a = (i + .7 * random()) / n * tau, z = lerp(rest + r + .1, hem - r - .1, (i * .618 + .15 * random()) % 1);
          const at = fill(a) - r;
          dots[i % 2].push(new THREE.SphereGeometry(r, 9, 7).translate(at * Math.cos(a), at * Math.sin(a), z));
        }
        base("dots0", "Sprinkles in the filling", c.accent, ...dots[0]);
        base("dots1", "More sprinkles in the filling", c.sprinkle, ...dots[1]);
      }
  }

  decorate(d, button, { height, outer, u, heart });
  return parts;
}

interface Dome { height: (x: number, y: number) => number; outer: Round; u: number; heart: boolean }

/** Everything on top of the upper biscuit. */
function decorate({ colors: c, sculpt: s }: Design, button: Paint, { height, outer, u, heart }: Dome) {
  const face = s.face !== "None", reach = (a: number, share: number) => outer(a) * share;
  /** Whether a point lies within a share of the outline, clear of the face. */
  const clear = (x: number, y: number, share: number, extra = 0) => Math.hypot(x, y) < reach(Math.atan2(y, x), share)
    && !(face && y < (1.2 + extra) * u && Math.abs(x) < (13 + extra) * u);

  if (face) {
    const middle = (heart ? -5.4 : -8) * u;
    const skin: Skin = (x, v) => {
      const y = middle + v, e = .4;
      return { at: [x, y, height(x, y)], yaw: 0, tilt: Math.atan2(2 * e, height(x, y + e) - height(x, y - e)) };
    };
    drawFace(s.face, c, (key, ...rest) => { if (key !== "blush" || s.cheeks || s.face === "Silly") button(key, ...rest); }, skin, 1.12 * u, { eye: 1.2, lift: 1.6 });
  }

  if (s.drizzle !== "None") {
    const random = dice(5), turn = heart ? .5 : -.62, w = .74 * Math.sqrt(u);
    const world = (x: number, y: number): XY => [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)];
    // How far a line at this height can run before it meets the edge.
    const until = (y: number, side: number) => {
      let x = 0;
      while (x < 60 * u) { const [px, py] = world(side * x, y); if (!clear(px, py, .955)) break; x += .25; }
      return x - .25;
    };
    const lines: XY[][] = [], span = outer(turn + Math.PI / 2);
    if (s.drizzle === "Stripes") {
      for (const at of [-.62, -.36, -.1, .12, .38, .64]) {
        const y = (at + .05 * (random() - .5)) * span, a = until(y, -1), b = until(y, 1);
        if (a + b < 6 * u) continue;
        lines.push(through([[-a, y], [(b - a) / 2, y + .4 * u * (random() - .5)], [b, y + .5 * u * (random() - .5)]]).map(p => world(...p)));
      }
    } else {
      // One line back and forth, slowing down into a drop at every turn.
      const turns: XY[] = [], n = 9;
      for (let i = 0; i < n; i++) {
        const y = lerp(.8, -.8, i / (n - 1)) * span, side = i % 2 ? 1 : -1, x = until(y, side);
        if (x > 2 * u) turns.push([side * x * (.86 + .14 * random()), y]);
      }
      if (turns.length > 2) lines.push(through(turns.flatMap(([x, y], i): XY[] =>
        i && i < turns.length - 1 ? [[x - 1.5 * u * Math.sign(x), y + 1.05 * u], [x, y], [x - 1.5 * u * Math.sign(x), y - 1.05 * u]] : [[x, y]])).map(p => world(...p)));
    }
    button("drizzle", "Drizzle", c.trim, ...lines.map((line, k) => {
      // Thicker where the line bends, and at both ends.
      const bend = line.map((_, i) => {
        const [a, b, e] = [line[Math.max(0, i - 4)], line[i], line[Math.min(line.length - 1, i + 4)]];
        const p = Math.atan2(b[1] - a[1], b[0] - a[0]), q = Math.atan2(e[1] - b[1], e[0] - b[0]);
        return i < 12 || i > line.length - 13 ? .6 : Math.min(1, Math.abs(Math.atan2(Math.sin(q - p), Math.cos(q - p))) / 1.4);
      });
      const soft = bend.map((_, i) => { let sum = 0; for (let j = -5; j <= 5; j++) sum += bend[clamp(i + j, 0, bend.length - 1)]; return sum / 11; });
      return icing(line, i => w * (1 + .62 * soft[i] + .1 * Math.sin(i * .23 + k)), height);
    }));
  }

  const random = dice(23), size = Math.sqrt(u);
  const scatter = (count: number, room: number, place: () => XY, make: (x: number, y: number, i: number) => void) => {
    const sites: XY[] = [];
    for (let i = 0; sites.length < count && i < 60 * count; i++) {
      const [x, y] = place();
      if (!clear(x, y, .9) || sites.some(([p, q]) => Math.hypot(p - x, q - y) < room)) continue;
      make(x, y, sites.length);
      sites.push([x, y]);
    }
  };
  const anywhere = (): XY => { const a = random() * tau, r = Math.sqrt(random()) * reach(a, .9); return [r * Math.cos(a), r * Math.sin(a)]; };
  /** A thin patch that follows the dome, with a torn edge. */
  const patch = (cx: number, cy: number, edge: Round, thick: (x: number, y: number) => number) => {
    const rows = 34, n = 260;
    const g = spin(2 * rows, n, (i, a): XY => {
      const t = i < rows ? i / (rows - 1) : (2 * rows - 1 - i) / (rows - 1);
      return [t * edge(a), i < rows ? -1 : 1];
    });
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = cx + p.getX(i), y = cy + p.getY(i), rim = i % (2 * rows);
      const t = rim < rows ? rim / (rows - 1) : (2 * rows - 1 - rim) / (rows - 1);
      p.setXYZ(i, x, y, height(x, y) + (p.getZ(i) < 0 ? -.45 : thick(x, y) * (1 - .6 * t ** 8)));
    }
    g.computeVertexNormals();
    return g;
  };

  switch (s.garnish) {
    case "Sprinkles": {
      const beads: Mesh[][] = [[], [], []], r = .82 * size;
      let last: XY = [0, 0];
      // Half of them land next to another one, as poured sprinkles do.
      scatter(s.sprinkles, 1.75 * size, () => {
        if (random() < .55 || !last[0]) return anywhere();
        const a = random() * tau;
        return [last[0] + 2 * size * Math.cos(a), last[1] + 2 * size * Math.sin(a)];
      }, (x, y, i) => { last = [x, y]; beads[i % 3].push(new THREE.SphereGeometry(r, 12, 9).translate(x, y, height(x, y) + .32 * r)); });
      // The cream is the third colour, so that four filaments are enough.
      [c.accent, c.sprinkle, c.cream].forEach((color, i) => button("pearls" + i, "Sprinkles " + (i + 1), color, ...beads[i]));
      break;
    }
    case "Nuts": {
      const chips: Mesh[] = [];
      // Chopped, so flat faces and sharp corners. They follow one band.
      scatter(58, 1.25 * size, () => {
        const along = (random() * 2 - 1) * 20 * u, off = (random() + random() - 1) * 9 * u, a = heart ? .5 : -.62;
        return [along * Math.cos(a) - off * Math.sin(a), along * Math.sin(a) + off * Math.cos(a) + (face ? 7 * u : 0)];
      }, (x, y) => {
        const k = size * (.6 + .75 * random() ** 2);
        const chip = ball(6, 4, v => v.multiplyScalar(k * (.8 + .4 * random()))).scale(1.35, .95, .6);
        chips.push(chip.rotateX(random() - .5).rotateY(random() - .5).rotateZ(random() * 6).translate(x, y, height(x, y) + .2 * k));
      });
      button("nuts", "Chopped nuts", c.wafer, ...chips);
      break;
    }
    case "Cocoa": {
      const cx = 4.5 * u, cy = (face ? 9 : 1.5) * u, r0 = 5.8 * u;
      const edge: Round = a => r0 * (1 + .22 * wobble(2 * Math.cos(a), 2 * Math.sin(a), 3) + .2 * wobble(7 * Math.cos(a), 7 * Math.sin(a), 1) + .08 * wobble(16 * Math.cos(a), 16 * Math.sin(a), 1));
      const dust = [patch(cx, cy, edge, (x, y) => .16 + .3 * crumbs(x * 1.3, y * 1.3, .5))];
      // Loose grains, fewer the further they are from the middle.
      for (let i = 0; i < 420; i++) {
        const a = random() * tau, r = r0 * (.8 + 1.35 * random() ** 1.8), x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
        const k = size * (.24 + .26 * random() ** 2);
        if (clear(x, y, .93)) dust.push(ball(5, 4, v => v.multiplyScalar(k)).translate(x, y, height(x, y) + .04));
      }
      button("dust", "Cocoa dust", c.wafer, ...dust);
      break;
    }
    case "Gold leaf": {
      // One stroke of a wide brush: straight sides, ragged where it lifts off.
      const turn = heart ? .55 : -.7, long = 13 * u, broad = (face ? 4.4 : 5.8) * u, cx = 3.4 * u, cy = (face ? 9 : 2) * u;
      const edge: Round = a => {
        const x = Math.cos(a - turn), y = Math.sin(a - turn), box = (Math.abs(x / long) ** 5 + Math.abs(y / broad) ** 5) ** -.2;
        const torn = Math.abs(x) * box / long;
        let r = box * (1 + .04 * wobble(5 * x, 5 * y, 2) - .3 * smoothstep(torn, .7, 1) * Math.max(0, wobble(y * box / broad * 3.2, Math.sign(x) * 7, 1) + .55 * wobble(y * box / broad * 9, Math.sign(x) * 5, 3) + .3));
        while (r > 1 && !clear(cx + r * Math.cos(a), cy + r * Math.sin(a), .94)) r -= .15;
        return r;
      };
      button("gold", "Gold leaf", c.wafer, patch(cx, cy, edge, (x, y) => {
        // Creases run across the bristle lines.
        const p = x * Math.cos(turn) + y * Math.sin(turn), q = y * Math.cos(turn) - x * Math.sin(turn);
        return .3 + .26 * wobble(p * .3, q * 1.7, 1) + .75 * Math.abs(wobble(p * .55, q * .45, 4)) + .22 * Math.abs(wobble(p * 1.3, q * 1.3, 9));
      }));
      break;
    }
    case "Cream and cherry": {
      const y0 = (face ? 6.6 : heart ? 1.5 : 0) * u, z0 = height(0, y0), k = face ? .82 * u : u;
      // Piped with a star nozzle, round and up to a soft peak.
      const n = 220, xyz: number[] = [], index: number[] = [], lobes = 6, sides = lobes * 6;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1), a = tau * 3 * t - 1.2, up = Math.max(0, (t - .3) / .7), r = 4.9 * (1 - up) ** .9, w = lerp(2.75, 1.5, t) * Math.sqrt(1 - (1 - Math.min(1, Math.min(t * 16, (1 - t) * 14) + .04)) ** 2);
        const ground = height(r * k * Math.cos(a), y0 + r * k * Math.sin(a)) - z0, z = lerp(ground + 1.5 * k, 7.4 * k, up);
        for (let j = 0; j < sides; j++) {
          const q = tau * j / sides, f = w * (1 + .17 * Math.cos(lobes * q + 30 * t));
          const out = r + f * Math.cos(q);
          xyz.push(k * out * Math.cos(a), y0 + k * out * Math.sin(a), z0 + z + k * f * .92 * Math.sin(q));
          const p = i * sides + j, o = i * sides + (j + 1) % sides;
          if (i < n - 1) index.push(p, o + sides, o, p, p + sides, o + sides);
          else index.push(o, p, n * sides + 1);
          if (!i) index.push(p, o, n * sides);
        }
      }
      for (const t of [0, 1]) { const a = tau * 3 * t - 1.2, r = 4.9 * (1 - t) * k; xyz.push(r * Math.cos(a), y0 + r * Math.sin(a), t ? z0 + 7.4 * k : height(r * Math.cos(a), y0 + r * Math.sin(a)) + 1.5 * k); }
      const swirl = new THREE.BufferGeometry();
      swirl.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
      swirl.setIndex(index);
      swirl.computeVertexNormals();
      button("whip", "Whipped cream", c.trim, swirl, turned([[0, -1.5], [5.4 * k, -1.5], [4.2 * k, 1.8 * k], [1.4 * k, 6.4 * k], [0, 6.8 * k]]).translate(0, y0, z0));
      const rise = z0 + 10.6 * k;
      button("cherry", "Cherry", c.accent, ball(36, 26, v => {
        const dimple = .28 * Math.exp(-7 * (v.x * v.x + v.y * v.y)) * (v.z > 0 ? 1 : .25);
        return new THREE.Vector3(v.x, v.y, v.z * (.94 - dimple)).multiplyScalar(3.15 * k);
      }).rotateX(.18).translate(0, y0, rise));
      const stem: XYZ[] = [[0, 0, 1.6], [.35, .3, 4], [1.5, .8, 6.6], [3.4, 1.2, 8.3]];
      button("stalk", "Cherry stalk", c.leaf, cord(stem.map(([x, y, z]): XYZ => [k * x, y0 + k * y, rise + k * z]), .5 * size), bead([3.4 * k, y0 + 1.2 * k, rise + 8.3 * k], [.8 * size, .8 * size, .6 * size]));
    }
  }
}
