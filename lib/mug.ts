import * as THREE from "three";
import ceramics from "./ceramics.json";
import type { Part } from "./build";
import type { Design } from "./types";
import { gardenArt, nightTop, type DrinkOptions } from "./drinks";
import { garden, mallow, night, starPuff, type Paint } from "./drinkTops";
import { bar, circle, extrude, mergeSimple, offset, resample, roundRect, scale, subtract, translate, union, type Paths } from "./geom";
import { bead, contour, cord, crownHeight, loft, mould, ovalSection, tau, turned, type XY } from "./sculptPrimitives";

type Mesh = THREE.BufferGeometry;
type Cup = DrinkOptions["cup"];
type Colours = Design["colors"];
const { sin, cos, PI, max, min, sqrt } = Math;
const { smoothstep, lerp } = THREE.MathUtils;
const polar = (r: number, a: number): XY => [r * cos(a), r * sin(a)];
const heart = () => contour([[0, 3.7], [-3.3, 5.3], [-6.2, 3.7], [-6.4, .5], [-4.3, -2.9], [0, -6.6],
  [4.3, -2.9], [6.4, .5], [6.2, 3.7], [3.3, 5.3]]);

// Wheel profiles and subdivision meshes baked in tools/blender/ceramics.py.
// Keep the foot taper separate: the lower wall has to fit the actual switch.
export const cupDepth = (cup: Cup) => ceramics.cups[cup].depth;
export const cupRise = (cup: Cup) => ceramics.cups[cup].rise;

export function cupRelief(cup: Cup, t: number, wall: number, angle = 0) {
  const profile = ceramics.cups[cup].relief;
  const u = THREE.MathUtils.clamp(t, 0, 1) * (profile.length - 1);
  const i = min(profile.length - 2, Math.floor(u));
  let dr = max(lerp(profile[i], profile[i + 1], u - i), min(0, 1.25 - wall));
  // Keep the relief clear of the turned foot and the rolled rim.
  if (cup === "Petal") dr += 2.68 * (.5 + .5 * cos(12 * angle)) ** .46 * max(0, sin(PI * t)) ** .79;
  if (cup === "Ribbed") dr += 1.42 * (.5 + .5 * cos(26 * angle)) ** .62 * smoothstep(t, .1, .31) * (1 - smoothstep(t, .74, .885));
  return dr;
}

type Surface = (z: number, angle?: number) => number;
function grip(s: DrinkOptions, H: number, R: number, bore: number, surface: Surface) {
  if (s.handle === "None") return null;
  const { xyz, triangles } = ceramics.handles[s.handle];
  const points = new Float32Array(xyz.length);
  // The two root centres are 18 mm apart in the Blender cage. Scale the
  // opening to follow the cup, without making tall mugs excessively thick.
  const high = H * .795, low = max(H * .245, min(9.25, H * .32));
  const reach = s.handleReach / 100 * THREE.MathUtils.clamp(R / 22, .83, 1.32);
  const width = s.handleWidth / 100;
  const outer = max(R, surface(H * .55));
  for (let i = 0; i < xyz.length; i += 3) {
    const x = xyz[i] / 1000, y = xyz[i + 1] / 1000 * width, h = xyz[i + 2] / 1000;
    const z = lerp(low, high, h / 18);
    const a = Math.asin(y / surface(z));
    const root = max(bore + .8, surface(z, a));
    // Drape the flared terminals around the ceramic wall. Away from the
    // roots, preserve the artist's arch and its open finger clearance.
    const join = smoothstep(x, 0, 15);
    const inside = x < 0 ? min(.98, (root - bore - .16) / 1.1) : 1;
    const r = lerp(root, outer, join) + x * (x < 0 ? inside : reach);
    points[i] = sqrt(max(0, r * r - y * y * (1 - join)));
    points[i + 1] = y;
    points[i + 2] = z;
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute("position", new THREE.BufferAttribute(points, 3));
  mesh.setIndex(triangles);
  mesh.computeVertexNormals();
  return s.leftHanded ? mesh.rotateZ(PI) : mesh;
}

export function sculptDrink(d: Design, radius: number, top: number, R: number, H: number, wall: number, bowl: { depth: number; height: number }) {
  const { colors: c, sculpt: s } = d;
  const parts: Part[] = [];
  const level = top + 2.36, k = radius / 18;
  const draw = (stage: "lid" | "shell"): Paint => (key, name, color, ...pieces) => {
    if (!pieces.length) return;
    const geo = mergeSimple(pieces);
    if (stage === "lid") {
      geo.scale(k, k, k);
      // Compress submerged portions into the drink so even oversized
      // animal heads cannot fill the switch socket below the lid.
      if (key !== "crown") {
        const p = geo.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const z = p.getZ(i);
          if (z < 0) p.setZ(i, z / (1 - z / 2));
        }
      }
      geo.translate(0, 0, level);
    }
    parts.push({ key: "sculpt-" + key, name, color, stage, geo, print: true });
  };
  const base = draw("shell"), button = draw("lid");
  const bore = R - wall;
  const surface = (z: number, a = 0) => R + cupRelief(s.cup, z / H, wall, a) - bowl.depth * max(0, 1 - z / bowl.height) ** 1.85;
  if (s.saucer) {
    // The saucer is an annulus fused to the foot. Leave the underside open
    // for the existing engraving, and provide a broad, flat print surface.
    const foot = surface(0) - 1.1, edge = R * (s.scallops ? 1.49 : 1.58), roll = edge - 1.15;
    const section: XY[] = [[foot, 0], [edge - 5.45, 0], [edge - 4.5, .25], [edge - 1, 1.92]];
    for (let i = 0; i <= 16; i++) {
      const a = -1.13 + 3.19 * i / 16;
      section.push([roll + 1.15 * cos(a), 3.09 + 1.15 * sin(a)]);
    }
    for (let i = 1; i <= 20; i++) {
      const t = 1 - i / 20;
      section.push([lerp(R, roll - .5, t), 1.86 + 2.26 * (s.scallops ? t * (.78 + .22 * t) : t * t)]);
    }
    section.push([foot, 1.86]);
    // Compress the rising lip of the supplied plate.stl into the outer
    // third of the saucer. The trim follows the same twelve lobes.
    const edgeShape = (r: number, z: number, a: number): XY => {
      if (!s.scallops) return [r, z];
      const t = smoothstep(r, R, roll - 1.6), petal = (.5 + .5 * cos(12 * a)) ** .62;
      return [r + R * .21 * t * (petal - .32), z * (1 + .16 * t)];
    };
    base("saucer", "Saucer", c.extra, mould(section, 240, edgeShape));
    if (s.rim) base("saucer-edge", "Saucer trim", c.trim, mould(ovalSection(roll, 4.18, .65, .32), 240, edgeShape));
  }
  if (s.saucer && !s.scallops) {
    base("saucer-well", "Saucer well", c.extra, mould(ovalSection(R + 1.2, 1.88, .81, .47), 192));
  }
  const handle = grip(s, H, R, bore, surface);
  if (handle) base("handle", "Cup handle", s.handleTrim ? c.trim : c.shell, handle);
  mugDecoration(s, c, base, R, H, bore, surface);

  // The slightly domed meniscus sits just below the lip. Keep its diameter
  // constant for every decoration so the drink can descend freely.
  const depth = 2.72 / k;
  button("crown", d.starter === "latte" ? "Coffee" : "Hot chocolate", c.lid, turned([[0, -depth], [17.96, -depth],
    ...Array.from({ length: 45 }, (_, i): XY => {
      const q = PI * i / 88;
      return [16.86 + 1.1 * cos(q), (sin(q) - 1) * 1.32 / k];
    }), [0, 0]], 160));
  if (d.starter === "latte") coffee(s, c, button);
  else cocoa(s, c, button);
  return parts;
}

function mugDecoration(s: DrinkOptions, c: Colours, base: Paint, R: number, H: number, bore: number, surface: Surface) {
  if (s.mugPattern === "Plain") return;
  if (s.mugPattern === "Stripes") {
    // Two lines of glaze with different widths, wrapped around the actual wall.
    const stripes = [[.32, .91], [.43, .48]].map(([centre, half]) =>
      mould(ovalSection(0, H * centre, .44, half, 16), 336, (r, z, a) => [surface(z, a) + r, z]));
    base("pinstripes", "Glaze stripes", c.accent, ...stripes);
    return;
  }
  if (s.mugPattern === "Ripple" || s.mugPattern === "Orbit") {
    const orbit = s.mugPattern === "Orbit", pieces: Mesh[] = [];
    const track = (a: number) => H * (.49 + (orbit ? .16 * sin(2 * a + .65) : .064 * cos(6 * a)));
    for (const dy of orbit ? [0] : [-2.05, 2.05]) {
      pieces.push(mould(ovalSection(.08, dy, .67, .8, 14), 288, (r, y, a) => {
        const z = track(a) + y;
        return [surface(z, a) + r, z];
      }));
    }
    if (orbit) for (let i = 0; i < 16; i++) {
      const a = i * tau / 16 - PI / 2;
      if (s.handle !== "None" && i === (s.leftHanded ? 12 : 4)) continue;
      const z = track(a) + (i % 2 ? -4.3 : 5.24);
      const size = min(R * .2, i % 4 ? 2.36 : 4);
      const g = i % 2 ? new THREE.SphereGeometry(.92, 18, 12) : starPuff(size, 1.16, 4).rotateX(PI / 2).rotateZ(a + PI / 2);
      pieces.push(g.translate(...polar(surface(z, a) + .2, a), z));
    }
    base("trail", orbit ? "Star trail" : "Ripple bands", c.accent, ...pieces);
    return;
  }
  if (s.mugPattern === "Daisies") {
    const petals: Mesh[] = [], centres: Mesh[] = [];
    // On thin cups a full sphere could extend through the shell into
    // the button path. Keep its visible half and flatten the embedded side.
    const bud = (a: number, z: number, r: number, raised = 0) => {
      const centre = surface(z, a) + raised;
      const depth = min(r, max(.45, centre - bore - .12));
      const sphere = new THREE.SphereGeometry(r, 32, 20);
      const p = sphere.attributes.position;
      if (depth < r) {
        for (let i = 0; i < p.count; i++) if (p.getX(i) < 0) p.setX(i, p.getX(i) * depth / r);
        sphere.computeVertexNormals();
      }
      return sphere.rotateZ(a).translate(...polar(centre, a), z);
    };
    for (let i = 0; i < 8; i++) {
      if (s.handle !== "None" && i === (s.leftHanded ? 6 : 2)) continue;
      const a = i * tau / 8 - PI / 2, size = min(R / 19, 1.16) * (i % 2 ? .76 : 1);
      const h = H * (.5 + .075 * sin(3 * a));
      for (let j = 0; j < 6; j++) {
        const [x, y] = polar(3.6 * size, j * tau / 6);
        const q = a + x / surface(h, a);
        petals.push(bud(q, h + y, 1.85 * size));
      }
      centres.push(bud(a, h, 1.98 * size, .48));
    }
    base("flowers", "Porcelain petals", c.accent, ...petals);
    base("centres", "Flower centres", c.leaf, ...centres);
    return;
  }
  if (s.mugPattern === "Drips") {
    const band = mould([[0, 0], [.55, .15], [.9, .56], [1.05, 1.1], [1.05, 1.7], [.9, 2], [.36, 2.32], [-.55, 2.35], [-.55, 0]], 384,
      (r, t, a) => {
        const drop = (1.7 + 3.4 * (.5 + .5 * cos(11 * a + 1.15 * sin(4 * a))) ** 1.6) * (.84 + .16 * sin(7 * a));
        const z = H - 4.1 + t - drop * (1 - smoothstep(t, .56, 1.9));
        return [surface(z, a) + r, z];
      });
    base("drips", "Dripping glaze", c.accent, band);
    return;
  }
  const snow = s.mugPattern === "Snowflakes", bits: Mesh[] = [];
  let stamp = heart();
  if (snow) {
    const strokes: Paths = [];
    for (let i = 0; i < 6; i++) {
      const a = PI / 2 + tau * i / 6;
      strokes.push(...bar([0, 0], polar(6, a), 1.48));
      for (const sign of [-1, 1]) strokes.push(...bar(polar(3.1, a), polar(5.25, a + sign * .38), 1.18));
    }
    stamp = union(strokes);
  }
  // Wrap the enamel around the belly, skipping the handle attachment.
  const heartEdge = snow ? [] : resample(stamp[0], .46);
  const n = 4 * max(2, Math.round(tau * R / 68)), size = min(1.14, H / 23, 5.6 * R / n / 14);
  for (let i = 0; i < n; i++) {
    const angle = i * tau / n - PI / 2, h = H * .52;
    if (s.handle !== "None" && i === (s.leftHanded ? 3 : 1) * n / 4) continue;
    const k = size * (i % 2 ? .63 : 1);
    // Subdivide the heart right to its centre so it bends with the wall.
    const g = snow ? extrude(scale(stamp, k), 1.34, -.46, .26)! : loft(18, heartEdge.length, (t, a) => {
      const [x, y] = heartEdge[Math.round(a * heartEdge.length / tau)];
      const r = k * (1 - (2 * t - 1) ** 2) ** .32;
      return [x * r, y * r, 1.56 * t - .5];
    });
    const pos = g.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      const z = h + pos.getY(j), a = angle + pos.getX(j) / surface(h);
      pos.setXYZ(j, ...polar(surface(z, a) + pos.getZ(j), a), z);
    }
    g.computeVertexNormals();
    bits.push(g);
    for (const sign of [-1, 1]) {
      const z = h + sign * 4.9 * size, a = angle + PI / n;
      bits.push(bead([...polar(surface(z, a), a), z], [.89, .89, .89]));
    }
  }
  base("enamel", s.mugPattern, c.accent, ...bits);
}

// Local coordinates for both drinks use an 18 mm radius, with zero at
// the liquid surface. All strokes and garnishes sink into their support.
function coffee(s: DrinkOptions, c: Colours, button: Paint) {
  const art = s.latteArt;
  if (s.crema && art !== "Beans" && art !== "Crema") {
    const bubbles: Mesh[] = [];
    for (let i = 0; i < 32; i++) {
      const a = i * 2.39996, r = 15.35 + .68 * sin(17 * i), size = .33 + .47 * (.5 + .5 * cos(4.2 * i));
      bubbles.push(new THREE.SphereGeometry(1, 14, 10).scale(size, size, .36).translate(...polar(r, a), .02));
    }
    button("bubbles", "Foam bubbles", c.cream, ...bubbles);
  }
  if (gardenArt(art)) return garden(art, c, button);
  if (art === "Plain") return;
  if (art === "Panda" || art === "Bear") {
    const panda = art === "Panda", ears: Mesh[] = [], eyes: Mesh[] = [], paws: Mesh[] = [], spots: Mesh[] = [];
    const head = bead([0, 1.25, .15], [9.4, 8.7, 8.8]);
    for (const sign of [-1, 1]) {
      ears.push(bead([sign * 7.15, 6.35, 3.55], [3.38, 3.1, 3.36]));
      paws.push(bead([sign * 8.3, -6.15, .48], [3.6, 3.4, 3.25]));
      const x = sign * 3.95;
      if (panda) spots.push(bead([x, -4.5, 5.18], [2.12, 1.28, 2.73], -.47 * sign));
      eyes.push(bead([x, panda ? -5.36 : -4.77, 5.44], [.85, .85, .95]));
    }
    button("foam", "Foam and paws", c.cream, bead([0, -.8, -.14], [12.4, 12.1, 1.35]), head, ...paws);
    button("ears", "Foam ears", panda ? c.detail : c.cream, ...ears);
    button("patches", "Panda patches", c.detail, ...spots);
    button("muzzle", "Milk muzzle", c.cream, bead([0, -6.7, 3.5], [3.5, 1.86, 2.4]));
    button("face", "Nose and smile", c.detail, bead([0, -8.45, 4.05], [.94, .56, .64]),
      cord([[-1.33, -8.18, 3.32], [-.71, -8.38, 3.03], [0, -8.5, 3.39], [.71, -8.38, 3.03], [1.33, -8.18, 3.32]], .31));
    button("eyes", "Eyes", panda ? c.cream : c.detail, ...eyes);
    return;
  }
  const pour = (p: Paths) => extrude(p, .98, -.32, .32)!;
  if (art === "Dusting" || art === "Lattice") {
    const r = 14.6;
    const height = (x: number, y: number) => 2.85 * sqrt(max(0, 1 - (x * x + y * y) / (r * r)));
    button("foam", "Milk froth", c.cream, bead([0, 0, 0], [r, r, 2.85]));
    if (art === "Dusting") {
      const flecks = Array.from({ length: 51 }, (_, i) => {
        const [x, y] = polar(12.54 * sqrt((i + .45) / 51), 2.4 * i + .13 * sin(i));
        const w = .43 + .45 * sin(1.82 * i) ** 2;
        return new THREE.SphereGeometry(1, 12, 8).scale(w, w * .81, .52).translate(x, y, height(x, y));
      });
      button("dusting", "Cocoa dusting", c.detail, ...flecks);
    } else {
      const lines: Mesh[] = [];
      for (const side of [-1, 1]) for (const x of [-10.2, -5.1, 0, 5.1, 10.2]) {
        const span = sqrt(13.45 ** 2 - x * x);
        lines.push(cord(Array.from({ length: 12 }, (_, i) => {
          const y = span * (2 * i / 11 - 1);
          return [x, y, height(x, y) + .09];
        }), .66).rotateZ(side * .74));
      }
      button("lattice", "Caramel lattice", c.detail, ...lines);
    }
    return;
  }
  if (art === "Beans" || art === "Crema") {
    const pool = contour(Array.from({ length: 20 }, (_, i) => {
      const a = i * tau / 20;
      return polar(12.9 + 1.25 * sin(3 * a + .5) + .34 * sin(7 * a), a);
    }));
    button("pool", "Crema", c.cream, pour(subtract(circle(0, 0, 16.5, 144), pool)));
    if (s.crema) {
      // Coffee shows through the thicker crema on the double shot.
      const bubbles = Array.from({ length: 19 }, (_, i) => {
        const a = i * 2.39996, size = .42 + .51 * sin(3.61 * i) ** 2;
        return bead([...polar(14.6 + .68 * sin(i * 7), a), .56], [size, size, .32]);
      });
      button("bubbles", "Coffee bubbles", c.lid, ...bubbles);
    }
    if (art === "Crema") return;
    // The centre cut follows a curved seam along the length of each bean.
    const beans = [-1, 1].map(sign => loft(44, 60, (t, a) => {
      const v = 2 * t - 1, r = sqrt(1 - v * v), x = 4.7 * r * cos(a);
      const crease = Math.exp(-(((x - sin(3.8 * v) * .68) / .64) ** 2));
      return [x, -7.35 * v, r * (4.1 * sin(a) - 1.75 * max(0, sin(a)) * crease)];
    }).rotateZ(sign < 0 ? -.55 : .45).translate(sign * 5.1, sign * 1.8, 1));
    button("beans", "Coffee beans", c.detail, ...beans);
    return;
  }

  // Mirror a tapered pour around the stem. Each pair curves back up at
  // its tips, leaving narrow channels of coffee between the leaves.
  const fan = (width: number, bottom: number, rise: number, thickness: number) => {
    const side: XY[] = [[0, bottom], [.44 * width, bottom + .19 * rise], [.88 * width, bottom + .54 * rise],
      [width, bottom + .9 * rise], [.91 * width, bottom + rise], [.72 * width, bottom + .67 * rise],
      [.35 * width, bottom + .29 * rise + thickness * .67], [0, bottom + thickness]];
    return contour([...side, ...side.slice(1, -1).reverse().map(([x, y]): XY => [-x, y])]);
  };
  const shapes: Paths[] = [];
  if (art === "Heart") {
    const core = translate(scale(heart(), 1.52), 0, 1);
    shapes.push(core, subtract(offset(core, 3.6), offset(core, 1.6)));
  } else if (art === "Tulip") {
    shapes.push(fan(13.2, -13.6, 16, 2.7), fan(10.25, -8.7, 14.5, 2.8), fan(7, -3.4, 11, 3),
      translate(scale(heart(), .73), 0, 8.65));
  } else {
    const wings: XY[] = [[0, -14.1], [6.4, -12.4], [11.5, -8.75], [13.68, -3.9], [13.35, 2.2],
      [12.1, 4.35], [11.45, 1], [10.2, -4.25], [6.4, -8.7], [0, -11.55]];
    shapes.push(contour([...wings, ...wings.slice(1, -1).reverse().map(([x, y]): XY => [-x, y])]));
    for (let i = 0; i < 5; i++) shapes.push(fan(8.5 - .96 * i, -9.25 + 3.58 * i, 9.2 - 1.05 * i, 2.12));
    shapes.push(translate(scale(heart(), .48), 0, 10.75));
  }
  button("foam", "Latte art", c.cream, ...shapes.map(pour));
}

function cocoa(s: DrinkOptions, c: Colours, button: Paint) {
  const kind = s.cocoaTopper, barOn = kind === "Chocolate" || kind === "Choc & wafer";
  const wafer = kind === "Wafer" || kind === "Choc & wafer";
  const whip = !s.whip ? null : kind === "Swirl" ? bead([0, 0, 0], [15, 15, 7]) : loft(86, 132, (t, a) => {
    const u = max(0, (t - .1) / .9), phase = 7 * (a - 1.95 * u);
    const fold = 1 - .245 * (.5 + .5 * cos(phase + .33 * sin(phase))) ** 1.4;
    const r = 14.4 * sqrt(1 - max(0, 1 - t * 10) ** 2) * (1 - u ** 1.42) ** .81 * fold;
    return [r * cos(a) + 2.7 * u ** 6, r * sin(a) - 1.1 * u ** 5, -1.05 + 16.7 * t + .75 * sin(a - 8 * t) * sin(PI * t)];
  });
  if (whip && nightTop(kind)) whip.scale(1, 1, .44);
  if (whip) button("whip", "Whipped cream", c.cream, whip);
  const height = whip ? crownHeight([whip], 0) : () => 0;
  const mallows: Mesh[] = [];
  const locations: XY[] = [];
  const width = s.mallows > 10 ? 4.8 : 5.65;
  // Start with an irregular ring, then fill in the gaps. Keep the back of
  // the mug clear for any biscuit, wafer or cinnamon sticks.
  for (let i = 0; i < 900 && mallows.length < s.mallows; i++) {
    const a = i * 2.399963 - 1.75, r = i < 5 ? 12.1 + .8 * sin(8 * a) : sqrt((i * .7548776) % 1) * 13.7;
    const [x, y] = polar(r, a);
    if ((barOn || wafer || kind === "Gingerbread" || kind === "Cinnamon") && y > 4 && ((barOn && x < 4) || (wafer && x > 3) || (!barOn && !wafer && x > -4))) continue;
    if ((whip && r < 5.4) || locations.some(([u, v]) => Math.hypot(x - u, y - v) < width * .91)) continue;
    const w = width * (.94 + .065 * sin(7 * i));
    const marshmallow = mallow(w).rotateX(.24 * sin(i + 2)).rotateY(.25 * cos(i * 5)).rotateZ(a);
    mallows.push(marshmallow.translate(x, y, height(x, y) + w * (whip ? .02 : .17)));
    locations.push([x, y]);
  }
  button("mallows", "Mini marshmallows", c.wafer, ...mallows);

  if (nightTop(kind)) return night(kind, c, button, s.whip);

  if (kind === "Shavings" || kind === "Chips") {
    const chips = kind === "Chips";
    const pieces = Array.from({ length: chips ? 12 : 26 }, (_, i) => {
      const [x, y] = polar((whip ? 11.35 : 14) * sqrt((i + .5) / (chips ? 12 : 26)), i * 2.4);
      const piece = chips
        ? turned([[0, -.69], [1.29, -.69], [1.54, .15], [1.32, .88], [.53, 1.7], [.23, 2.49], [0, 2.59]], 24)
        : extrude(roundRect(0, 0, 2.36 + .68 * sin(i), 1.17, .25), 1.24, -.58, .18)!;
      return piece.rotateX(.32 * sin(2 * i)).rotateZ(1.76 * i).translate(x, y, height(x, y));
    });
    button("flakes", chips ? "Chocolate chips" : "Chocolate shavings", c.detail, ...pieces);
  }
  if (kind === "Swirl") {
    // Trace the rising cream surface. The syrup is embedded all along its length.
    const syrup = loft(224, 18, (t, a) => {
      const r = 1.2 + 12.4 * t, q = t * tau * 3.16;
      const w = .94 * sqrt(min(1, t * 24, (1 - t) * 24));
      const [x, y] = polar(r - w * cos(a), q);
      return [x, y, (whip ? 7 * sqrt(1 - (x * x + y * y) / 225) : 0) + w * sin(a)];
    });
    button("syrup", "Caramel swirl", c.detail, syrup);
  }

  // Standing garnishes tilt away from the centre of the press surface.
  const sit = (g: Mesh, x: number, y: number, tilt: number) =>
    g.rotateX(1.34).rotateY(tilt).translate(x, y, whip ? 6.1 : 0);
  if (kind === "Gingerbread") {
    const biscuit = union([...circle(0, 11, 4.6, 64), ...bar([0, 1], [0, 6], 6.6),
      ...bar([-5.6, 6], [5.6, 6], 3.9), ...bar([0, 2.8], [-3.5, -1.2], 4.3), ...bar([0, 2.8], [3.5, -1.2], 4.3)]);
    const place = (g: Mesh) => sit(g, 4, 7, .28);
    button("ginger", "Gingerbread", c.detail, place(extrude(offset(offset(biscuit, .65), -.65), 3.9, -1.95, .63)!));
    const icing = [cord([[-1.72, 10.65, 1.98], [-.85, 9.86, 1.98], [0, 9.67, 1.98], [.85, 9.86, 1.98], [1.72, 10.65, 1.98]], .37)];
    for (const sign of [-1, 1]) {
      icing.push(bead([sign * 1.69, 12, 1.93], [.62, .7, .52]));
      icing.push(cord([[sign * 5, 4.48, 1.9], [sign * 5.49, 6, 1.9], [sign * 5, 7.52, 1.9]], .36));
    }
    for (const y of [2.1, 4.2, 6.3]) icing.push(bead([0, y, 1.93], [.67, .67, .49]));
    button("icing", "Cookie icing", c.wafer, ...icing.map(place));
  }
  if (kind === "Cinnamon") {
    const sticks = [0, 1].map(i => {
      const h = i ? 14 : 17.5;
      // A deep indentation at the end suggests rolled bark.
      return turned([[0, -2], [1.93, -2], [2, h - .3], [1.78, h], [1.32, h], [1.1, h - .3], [.84, h - 3.5], [0, h - 3.8]], 36)
        .rotateY(.06 + .2 * i).rotateX(-.18).translate(2 + 4.25 * i, 9, 0);
    });
    button("cinnamon", "Cinnamon", c.detail, ...sticks);
  }
  if (barOn) {
    const crumbs = Array.from({ length: 21 }, (_, i) => {
      const r = .58 + .42 * sin(7.3 * i) ** 2;
      return bead([...polar(3 + 12 * ((i * .618) % 1), 3.74 * i), 0], [r, r * .81, .58]);
    });
    if (!whip) button("crumbs", "Chocolate chips", c.detail, ...crumbs);
    const tiles = [extrude(roundRect(0, 4.65, 13.8, 14.3, .75), 2.85, -1.8, .32)!];
    for (const x of [-3.29, 3.29]) for (const y of [1.36, 8.03])
      tiles.push(extrude(roundRect(x, y, 6.04, 6.08, .62), 1.94, .72, .68)!);
    button("chocolate", "Chocolate squares", c.detail, ...tiles.map(g => sit(g, -5, 7.9, -.24)));
  }
  if (wafer) {
    const bands: Mesh[][] = [[], []];
    for (let i = 0; i < 8; i++) {
      const h = i * 2.55 - 2.1;
      bands[i % 2].push(turned([[0, h], [1.93, h], [1.93, h + 2.55], [0, h + 2.55]], 40)
        .rotateY(.24).rotateX(-.13).translate(10.4, 1.75, 0));
    }
    button("wafer", "Wafer roll", c.wafer, ...bands[1]);
    button("stripes", "Wafer stripes", c.detail, ...bands[0]);
  }
}
