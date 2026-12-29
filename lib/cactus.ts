import * as THREE from "three";
import { bead, loft, tau, turned, type XYZ } from "./sculptPrimitives";
import type { Design } from "./types";

const { cos, sin, PI, sqrt } = Math;
type Mesh = THREE.BufferGeometry;
type Add = (key: string, name: string, color: string, shapes: Mesh[]) => void;
type Point = (t: number, angle: number) => XYZ;

// A low, blunt areole. Tufts are a single scalloped solid, even at the
// smallest print size, with a slight depression between the five lobes.
function areole(at: XYZ, normal: XYZ, r: number, tuft: boolean) {
  if (!tuft) return new THREE.SphereGeometry(r, 12, 8).translate(...at);
  const axis = new THREE.Vector3(...normal).normalize();
  const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis);
  return loft(10, 30, (t, a) => {
    const lobe = .5 + .5 * cos(5 * a);
    const spread = 2 * sqrt(t * (1 - t)) * r * (.92 + .56 * lobe);
    return [spread * cos(a), spread * sin(a), r * (1.5 * t - .62 + .32 * lobe * sin(PI * t))];
  }).applyQuaternion(rotation).translate(...at);
}

// Turn a horizontal ribbed shoot up through a quarter circle. The cross
// section travels with the tangent so the grooves run around the elbow.
function branch(side: number, start: number, length: number, ribs: number) {
  const bend = 7.7, radius = 3.65, arc = bend * PI / 2;
  const surface: Point = (t, a) => {
    const along = t * (arc + length + radius);
    const angle = Math.min(PI / 2, along / bend);
    const cap = Math.max(0, (along - arc - length) / radius);
    const width = radius * sqrt(Math.max(0, 1 - cap * cap)) * (1 - .115 * (.5 - .5 * cos(ribs * a)) ** 2);
    const x = 4.4 + sin(angle) * (bend + width * cos(a));
    const z = start + bend - cos(angle) * (bend + width * cos(a)) + Math.max(0, along - arc);
    return [side * x, side * width * sin(a), z];
  };
  return { mesh: loft(52, 12 * ribs, surface), surface };
}

// The angular width, curled edges and centre crease vary by species.
// Embed every petal root in the central cushion, including the upper tier.
function blossom({ sculpt: s, colors: c }: Design, at: XYZ, tilt: number, turn: number, add: Add) {
  const petals: Mesh[] = [], size = s.flowerSize / 100;
  const place = (g: Mesh) => g.scale(size, size, size).rotateX(tilt).rotateZ(turn).translate(...at);
  const ring = (count: number, phase: number, length: number, width: number, lift: number, base: number, pointed: boolean) => {
    for (let i = 0; i < count; i++) {
      const angle = phase + tau * i / count;
      const petal = loft(24, 24, (t, a) => {
        const round = 2 * sqrt(t * (1 - t)), v = cos(a);
        const spread = round * (pointed ? 1.32 - .95 * t : .55 + .96 * t);
        const fold = .72 * v * v + .2 * Math.exp(-42 * v * v);
        return [.38 + length * t, width * spread * v,
          base + lift * t ** 1.55 + spread * fold + (1.15 - .24 * t) * round * sin(a)];
      });
      petals.push(place(petal.rotateZ(angle)));
    }
  };
  switch (s.cactusFlower) {
    case "Daisy":
      ring(6, .12, 8.35, 2.85, 2.2, 1.15, false);
      break;
    case "Star":
      ring(8, .23, 6.9, 2.04, 2.75, .8, true);
      ring(6, .6, 4.85, 1.8, 3.25, 1.1, true);
      break;
    case "Lotus":
      ring(10, .52, 7.45, 1.87, 2.15, .72, false);
      ring(8, .16, 5.65, 1.8, 3.5, .98, false);
      ring(6, .48, 3.8, 1.52, 4.5, 1.45, true);
      break;
  }
  petals.push(place(bead([0, 0, .77], [3.65, 3.65, 1.88])));
  add("blossom", s.cactusFlower + " petals", c.accent, petals);
  const z = s.cactusFlower === "Lotus" ? 3.7 : 2.48;
  const heart: Mesh[] = [place(bead([0, 0, z], [2.65, 2.65, 1.85]))];
  for (let i = 0; i < 9; i++) {
    const a = tau * i / 9;
    heart.push(place(new THREE.SphereGeometry(.53, 12, 8).translate(1.75 * cos(a), 1.75 * sin(a), z + 1.31)));
  }
  add("pollen", "Flower centre", c.extra, heart);
}

export function sculptCactus(design: Design, add: Add) {
  const { sculpt: s, colors: c } = design;
  const tissue: Mesh[] = [], dots: Mesh[] = [];
  let sideBud: XYZ | undefined;
  const twist = s.ribTwist * PI / 180;
  // Parameterize the crests once for both the skin and raised detail.
  // The dots then stay planted when the rib count or twist changes.
  function stem(x: number, y: number, height: number, width: number, lean: number, depth: number, rows: number) {
    const cushion = s.cactus === "cushion", barrel = s.cactus === "barrel";
    const point: Point = (t, a) => {
      const theta = a + twist * t;
      const shoulder = barrel ? .37 : cushion ? .48 : .66;
      const dome = Math.max(0, (t - shoulder) / (1 - shoulder));
      const foot = Math.max(0, 1 - t / shoulder);
      const profile = sqrt(Math.max(0, 1 - dome ** 2)) * (1 - (barrel ? .26 : .16) * foot ** 2);
      const ridge = .5 + .5 * cos(s.ribs * a);
      const bumps = (.5 - .5 * cos(tau * rows * t)) * ridge;
      const skin = cushion ? .87 + .16 * bumps ** .72 : 1 - depth * (1 - ridge) ** 1.65 + .015 * bumps;
      const r = width * profile * skin;
      return [x + lean * t + r * cos(theta), y + r * sin(theta), -.55 + (height + .55) * t];
    };
    tissue.push(loft(cushion ? 132 : 54, s.ribs * 14, (t, a) => t === 0 ? [x, y, -.7] : point(t, a)));
    // Attach to the nearest forward crest on the primary stem. Even a
    // large flower on the shortest barrel must stay above the pot rim.
    if (s.sideFlower && !sideBud) {
      const t = barrel ? .84 : .77;
      const step = tau / s.ribs;
      const a = Math.round((-1.16 - twist * t) / step) * step;
      sideBud = point(t, a);
    }
    if (!s.dots) return;
    for (let j = 0; j < rows; j++) {
      const t = (j + .5) / rows;
      const sparse = width < 8 || (s.tufts && (s.ribs >= 12 || cushion)) || (t > .87 && s.ribs > 10);
      for (let i = 0; i < s.ribs; i += sparse ? 2 : 1) {
        const a = tau * i / s.ribs, at = point(t, a), theta = a + twist * t;
        // Skip the hidden seams where the three columns meet.
        if (s.cactus === "trio" && Math.abs(at[0]) < 5.3 && x !== 0 && t < .72) continue;
        const normal: XYZ = [cos(theta), sin(theta), Math.max(-.25, (t - .57) * 2.55)];
        dots.push(areole(at, normal, width < 8 ? .65 : cushion ? .67 : .85, s.tufts));
      }
    }
  }

  let tip: XYZ, tilt = .34;
  switch (s.cactus) {
    case "barrel":
      stem(0, 0, 19.8, 13.7, 0, .24, 4);
      tip = [0, 0, 19.45];
      break;
    case "torch":
      stem(0, 0, 33.5, 11.6, 0, .135, 8);
      tip = [0, 0, 33.1];
      break;
    case "cushion":
      stem(0, 0, 28.5, 12.05, 0, 0, 9);
      tip = [0, 0, 28.2];
      break;
    case "trio":
      stem(.2, -2.7, 32, 6.6, -.5, .21, 6);
      stem(-7, 1.5, 28.5, 5.65, -2.25, .18, 6);
      stem(7.1, 1.2, 25.2, 5.35, 2.5, .19, 5);
      tip = [-.3, -2.7, 31.6];
      break;
    case "saguaro": {
      stem(0, 0, 32.2, 7.7, 0, .13, 7);
      const ribs = Math.max(6, s.ribs - 3);
      for (const side of [-1, 1]) {
        const arm = branch(side, side === 1 ? 11.8 : 9.4, side === 1 ? 6.1 : 4.5, ribs);
        tissue.push(arm.mesh);
        if (s.dots) for (const t of [.4, .59, .76, .9]) {
          for (let i = 0; i < ribs; i += 2) {
            const a = tau * i / ribs;
            dots.push(areole(arm.surface(t, a), [side * cos(a), side * sin(a), t - .68], .65, s.tufts));
          }
        }
      }
      tip = [0, 0, 31.8];
      break;
    }
    case "ears": {
      const pad = (x: number, z: number, width: number, depth: number, height: number, angle: number) => {
        const place = (mesh: Mesh) => mesh.rotateY(angle).translate(x, 0, z);
        tissue.push(place(bead([0, 0, 0], [width, depth, height])));
        if (!s.dots) return;
        for (let row = -2; row <= 2; row++) {
          const v = row * .34;
          for (const u of row % 2 ? [-.32, .32] : [-.61, 0, .61]) {
            for (const side of [-1, 1]) {
              const w = side * sqrt(1 - u*u - v*v);
              dots.push(place(areole([u * width, w * depth, v * height], [u, w, v], width > 6 ? .9 : .68, s.tufts)));
            }
          }
        }
      };
      pad(0, 9.2, 9.8, 7.4, 10.4, 0);
      pad(-5.95, 22, 5.55, 4.3, 8.45, -.46);
      pad(5.95, 23.2, 5.35, 4.2, 9.25, .38);
      sideBud = [2.9, -5.35, 15.3];
      tip = [8.9, -.7, 31.25];
      tilt = .51;
      break;
    }
  }
  if (!s.pebbles) {
    add("sand", "Sand", c.lid, [turned([[0, -.48], [14.87, -.48], [14.87, .5], [14.75, 1.05],
      [14.48, 1.35], [13.9, 1.5], [12.65, 1.52], [11.7, 1.55], [0, 1.6]])]);
  }
  add("crown", "Cactus body", c.leaf, tissue);
  if (s.dots) add("dots", s.tufts ? "Spine tufts" : "Spine dots", c.cream, dots);
  if (s.flowering) {
    if (s.sideFlower && sideBud) blossom(design, sideBud, s.cactus === "barrel" ? .96 : 1.22, .38, add);
    else blossom(design, tip, tilt, 0, add);
  }
}
