import * as THREE from "three";
import { bounds, circle, extrude, mergeSimple, offset, scale, solid, transform, union, type Paths } from "./geom";
import type { Part } from "./build";
import type { Design } from "./types";
import type { Starter } from "./starters";

import { contour, pillow, bead, cord, tau, turned, mould, ovalSection, crownHeight, type XY, type XYZ } from "./sculptPrimitives";
import { padOutline, sculptCharacter, stemRelief } from "./characters";

function star() {
  const points: XY[] = [];
  for (let i = 0; i < 5; i++) {
    const a = i * tau / 5;
    for (const [x, y] of [[5.1, 19], [0, 22.8], [-5.1, 19], [-9.3, 12.8]]) {
      points.push([x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
    }
  }
  return contour(points);
}

const boughs = [
  { y: -14, w: 24, h: 12, rise: 7 },
  { y: -1, w: 20, h: 12.5, rise: 8.5 },
  { y: 11, w: 14.5, h: 14, rise: 10.5 },
];
function bough({ y, w, h }: typeof boughs[number]) {
  const side: XY[] = [[0, 1.04], [.29, .86], [.78, .08], [.99, -.53], [.94, -.8], [.68, -.84],
    [.42, -1], [.22, -.96], [0, -.88]];
  return contour([...side, ...side.slice(1, -1).reverse().map(([x, y]): XY => [-x, y])].map(([u, v]) => [u * w, y + v * h]));
}

function footprint(id: Starter): Paths {
  switch (id) {
    case "star": return star();
    case "heart": return contour([[0, 11.8], [-6, 16.7], [-13, 17.3], [-19, 13.2], [-21, 5.3],
      [-18, -4.4], [-10, -13.3], [0, -19.3], [10, -13.3], [18, -4.4], [21, 5.3], [19, 13.2], [13, 17.3], [6, 16.7]]);
    case "tree": return solid(union(boughs.flatMap(bough), transform(star(), (x, y) => [x * .39, 22 + y * .39])));
    default: return circle(0, 0, 20, 160);
  }
}

export function starterOutline(id: Starter, size: number, inset: number, options: Design["sculpt"]) {
  const shape = id === "paw" ? padOutline(options.pad) : footprint(id), box = bounds(shape)!;
  const lid = scale(shape, (size - 2 * inset) / Math.max(box.w, box.h));
  return { lid, shell: offset(lid, inset) };
}

// Raised rim, turned bamboo hoops and the curved cup profile. Only the
// outside moves, leaving the bore straight for the full switch travel.
export function wallProfile(id: Starter | null, h: number, wall: number, options: Design["sculpt"]) {
  if (id === "mushroom") return (_x: number, _y: number, z: number) => stemRelief(options.stem, z / h);
  if (id === "bun") return (_x: number, _y: number, z: number) =>
    .16 * Math.cos(tau * 2 * z / h) + .45 * Math.exp(-((z - h + 2.3) ** 2));
  if (id === "latte") return (_x: number, _y: number, z: number) =>
    -Math.min(4.2, wall - 1.25) * (1 - z / h) ** 2;
  if (id === "bunny") return (_x: number, _y: number, z: number) =>
    -(wall - 1.3) * (1 - .75 * z / h) * THREE.MathUtils.smoothstep(1 - z / h, .27, .34);
  if (id === "star" || id === "heart" || id === "tree") return (_x: number, _y: number, z: number) =>
    .38 * Math.sin(Math.PI * z / h) ** 2 - .23 * Math.exp(-((z - 3) ** 2) / .24);
  if (id === "panic") return (_x: number, _y: number, z: number) =>
    -.8 * THREE.MathUtils.smoothstep(1 - z / h, .32, .36) - .26 * Math.exp(-((z - 3) ** 2));
  if (id === "egg" && options.pan) return (_x: number, _y: number, z: number) =>
    -Math.min(1, wall - 1.3) * (1 - z / h);
  if (id === "paw" || id === "egg") return (_x: number, _y: number, z: number) =>
    .54 * Math.sin(Math.PI * z / h) ** 2;
}

const REPEATED_SCULPT_GROUPS: Record<string, string> = {
  sugar0: "sprinkles",
  sugar1: "sprinkles",
  spots: "spots",
  toes: "toes",
  claws: "claws",
  bolts: "bolts",
  slots: "slots",
  rivet: "rivet",
  paws: "paws",
  red: "baubles",
  hoops: "hoops",
  blush: "blush",
  glints: "glints",
  snow: "snow",
  ears: "ears",
  inner: "inner",
  stripes: "stripes",
};

/**
 * Split a merged BufferGeometry into disconnected triangle components
 * in deterministic order of first appearance.
 */
function splitGeometryComponents(geo: THREE.BufferGeometry): THREE.BufferGeometry[] {
  const src = geo.index ? geo.toNonIndexed() : geo;
  const pos = src.getAttribute("position");
  if (!pos || pos.count < 3) return [geo];

  const triCount = Math.floor(pos.count / 3);
  if (triCount <= 1) return [geo];

  const parent = new Int32Array(triCount);
  for (let i = 0; i < triCount; i++) parent[i] = i;

  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const unite = (a: number, b: number) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  const vertOwner = new Map<string, number>();
  for (let t = 0; t < triCount; t++) {
    const base = t * 3;
    for (let j = 0; j < 3; j++) {
      const idx = base + j;
      const key = `${Math.round(pos.getX(idx) * 1e4)},${Math.round(pos.getY(idx) * 1e4)},${Math.round(pos.getZ(idx) * 1e4)}`;
      const owner = vertOwner.get(key);
      if (owner === undefined) vertOwner.set(key, t);
      else unite(t, owner);
    }
  }

  const groups = new Map<number, number[]>();
  for (let t = 0; t < triCount; t++) {
    const root = find(t);
    let list = groups.get(root);
    if (!list) {
      list = [];
      groups.set(root, list);
    }
    list.push(t);
  }

  if (groups.size <= 1) return [geo];

  const nrm = src.getAttribute("normal");
  const out: THREE.BufferGeometry[] = [];
  for (const tris of groups.values()) {
    const pArr = new Float32Array(tris.length * 9);
    const nArr = nrm ? new Float32Array(tris.length * 9) : null;
    for (let i = 0; i < tris.length; i++) {
      const srcBase = tris[i] * 3;
      const dstBase = i * 9;
      for (let j = 0; j < 3; j++) {
        const vi = srcBase + j;
        const off = dstBase + j * 3;
        pArr[off] = pos.getX(vi);
        pArr[off + 1] = pos.getY(vi);
        pArr[off + 2] = pos.getZ(vi);
        if (nArr && nrm) {
          nArr[off] = nrm.getX(vi);
          nArr[off + 1] = nrm.getY(vi);
          nArr[off + 2] = nrm.getZ(vi);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pArr, 3));
    if (nArr) g.setAttribute("normal", new THREE.BufferAttribute(nArr, 3));
    else g.computeVertexNormals();
    out.push(g);
  }
  return out;
}

function expandRepeatedSculptParts(rawParts: Part[]): Part[] {
  const out: Part[] = [];
  const groupCounters = new Map<string, number>();

  for (const p of rawParts) {
    const rawKey = p.key.startsWith("sculpt-") ? p.key.slice("sculpt-".length) : p.key;
    const group = REPEATED_SCULPT_GROUPS[rawKey];
    if (!group) {
      out.push({
        ...p,
        semanticType: p.semanticType ?? `sculpt:${rawKey}`,
        componentGroup: p.componentGroup ?? rawKey,
        instanceId: p.instanceId ?? "0",
        matchKey: p.matchKey ?? `sculpt:${rawKey}`,
      });
      continue;
    }

    const components = splitGeometryComponents(p.geo);
    for (const compGeo of components) {
      const idx = groupCounters.get(group) ?? 0;
      groupCounters.set(group, idx + 1);
      out.push({
        ...p,
        key: `sculpt-${group}-${idx}`,
        geo: compGeo,
        semanticType: `sculpt:${group}`,
        componentGroup: group,
        instanceId: String(idx),
        matchKey: `sculpt:${group}`,
      });
    }
  }
  return out;
}

export function sculpt(id: Starter, lid: Paths, top: number, shellH: number, shellRadius: number, wall: number, d: Design) {
  if (id === "paw" || id === "egg" || id === "macaron" || id === "panic" || id === "cat" || id === "mushroom")
    return expandRepeatedSculptParts(sculptCharacter(id, lid, top, shellH, d));
  const colors = d.colors;
  const parts: Part[] = [];
  const add = (key: string, name: string, color: string, geo: THREE.BufferGeometry, stage: Part["stage"] = "lid") =>
    parts.push({ key: "sculpt-" + key, name, color, geo, stage, print: true });
  const b = bounds(lid)!, template = bounds(footprint(id))!;
  const k = b.w / template.w;
  const x0 = b.cx - template.cx * k, y0 = b.cy - template.cy * k;
  const local = (x: number, y: number): XY => [x0 + k * x, y0 + k * y];
  const z = top - .3;
  const domes = id === "tree"
    ? boughs.map(t => pillow(transform(bough(t), local), local(0, t.y), z, t.rise * k, "cushion"))
    : id === "latte" ? [turned([[0, z], ...Array.from({ length: 45 }, (_, i): XY => {
      const a = i * tau / 176;
      return [b.w / 2 - 1.55 * (1 - Math.cos(a)), z + 2.55 * Math.sin(a)];
    }), [0, z + 2.55]])]
    : [pillow(lid, local(0, 0), z, k * ({ star: 14.7, heart: 15.6, bun: 19.6, bunny: 17.2 })[id],
      id === "bun" ? "bao" : id === "star" ? "cushion" : id)];
  add("crown", "Sculpted crown", colors.lid, mergeSimple(domes));

  // Place details against the triangles of the curved cap. The strokes
  // sink partway into it so the slicer sees a continuous, attached part.
  const heightAt = id === "tree" || id === "star" || id === "heart" ? crownHeight(domes, top) : () => top;
  const surface = (x: number, y: number, lift = 0): XYZ => {
    const xy = local(x, y);
    return [...xy, heightAt(...xy) + lift * k];
  };
  const dot = (x: number, y: number, w: number, d: number, h: number, lift = 0) =>
    bead(surface(x, y, lift), [w * k, d * k, h * k]);
  const line = (points: XY[], r: number) => cord(points.map(([x, y]) => surface(x, y)), r * k);

  const R = shellRadius, H = shellH;
  if (id === "latte") {
    // Thin tapered pours with a pointed tail and a heart in the centre.
    const pours = [transform(footprint("heart"), (x, y) => local(x * .245, 7.7 + y * .235))];
    for (const [w, y, drop] of [[8.05, 10.6, 12.8], [11.6, 8.9, 17.1], [15.6, 7.7, 22.2]]) {
      const right: XY[] = [[0, y - drop], [.35 * w, y - drop + 2.4], [.82 * w, y - drop + 5.3],
        [w, y - drop * .39], [.92 * w, y - 1.95], [.73 * w, y], [.83 * w, y - 3.8],
        [.67 * w, y - drop + 7.05], [.27 * w, y - drop + 4.1], [0, y - drop + 3.05]];
      pours.push(transform(contour([...right, ...right.slice(1, -1).reverse().map(([x, v]): XY => [-x, v])]), local));
    }
    add("foam", "Milk foam", colors.cream, mergeSimple(pours.map(p => extrude(p, .82, z + 2.05, .14))));
    // Keep both handle ends clear of the coffee plate on thin cups.
    const join = Math.max(2.4 - wall, -1);
    const joint = R + Math.max(join, -Math.min(4.2, wall - 1.25) * .6);
    add("handle", "Cup handle", colors.shell, cord([[R + join, 0, H * .79], [R + 6, 0, H * .82],
      [R + 10.5, 0, H * .68], [R + 10, 0, H * .49], [R + 5.6, 0, H * .4], [joint, 0, H * .32]], 2.25), "shell");
  } else if (id === "tree") {
    const snow = [[7.4, 15.35, 1.6], [12.75, 3.4, 1.95], [17.2, -9.35, 2.1]].map(([w, y, thick]) => {
      const drift = new THREE.SphereGeometry(1, 32, 72).rotateZ(Math.PI / 2);
      const pos = drift.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i), v = pos.getY(i), f = Math.cos(3 * Math.PI * u + .4);
        const x = w * u;
        const mid = y - 1.3 * u*u - .88 * f;
        const [px, py, pz] = surface(x, mid + v * (thick + .52 * f));
        pos.setXYZ(i, px, py, pz + 1.55 * pos.getZ(i) * k);
      }
      drift.computeVertexNormals();
      return drift;
    });
    add("snow", "Snow", colors.cream, mergeSimple(snow));
    const goldShape = transform(star(), (x, y) => local(x * .35, 22 + y * .35));
    const gold = mergeSimple([extrude(goldShape, 8.8 * k, z, .7 * k),
      pillow(goldShape, local(0, 22), z + 8 * k, 5 * k, "cushion")]);
    const ornaments = (points: XY[]) => points.map(([x, y]) => dot(x, y, 2, 2, 2.15, .2));
    add("red", "Baubles", colors.accent, mergeSimple(ornaments([[4.5, 9], [-10, -3], [9, -17.4]])));
    add("gold", "Star and baubles", colors.detail, mergeSimple([gold, ...ornaments([[-4, 9], [0, -3], [-18, -16], [1, -17], [17, -16]])]));
    const cane: XY[] = [[6.1, -6.6], [6.5, -4.7], [6.9, -2.8], [7.4, -.95], [8.35, .32], [10, .58], [11.4, -.16], [11.7, -1.6]];
    const stripes = [[], []] as THREE.BufferGeometry[][];
    for (let i = 1; i < cane.length; i++) stripes[i % 2].push(line(cane.slice(i - 1, i + 1), i % 2 ? 1.33 : 1.29));
    add("cane", "Candy cane", colors.cream, mergeSimple(stripes[0]));
    const bow: THREE.BufferGeometry[] = [dot(-8.5, -16.3, 1.66, 1.7, 2.1, .95)];
    for (const sign of [-1, 1]) {
      const wing = bead([0, 0, 0], [1, 1, 1]);
      const p = wing.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i), v = p.getY(i);
        const [x,y,h] = surface(-8.5 + sign * 2.86 + 2.8 * u, -16 + v * (2.42 + 1.6 * u * sign));
        p.setXYZ(i, x, y, h + k * (.54 + 1.68 * p.getZ(i)));
      }
      wing.computeVertexNormals();
      bow.push(wing);
      bow.push(line([[-8.5, -16.5], [-8.5 + sign * 1.45, -18], [-8.5 + sign * 2.65, -19.7]], 1.05));
    }
    add("ribbon", "Ribbon and candy stripes", colors.accent, mergeSimple([...bow, ...stripes[1]]));
  } else {
    const side = id === "bun" || id === "bunny";
    const eyes: THREE.BufferGeometry[] = [], blush: THREE.BufferGeometry[] = [], glints: THREE.BufferGeometry[] = [];
    if (id === "bunny") {
      const ears = [], centers = [];
      for (const s of [-1, 1]) {
        ears.push(bead([...local(s * 6.4, 1.2), z + 18.1 * k], [6.25 * k, 6.2 * k, 11.5 * k], .085 * s));
        centers.push(bead([...local(s * 6.85, -3.7), z + 22 * k], [2.75 * k, 1.45 * k, 5.35 * k], .085 * s));
      }
      add("ears", "Bunny ears", colors.lid, mergeSimple(ears));
      add("inner", "Inner ears", colors.accent, mergeSimple(centers));
      add("pot", "Rolled pot lip", colors.shell, mergeSimple([mould(ovalSection(R - .25, H - 3.8, 1.12, 3.7)),
        mould(ovalSection(R - wall * .44, H - .45, Math.min(1.25, wall * .41), .86))]), "shell");
    }
    if (id === "bun") {
      const hoops = [2.1, H * .52, H - 2.1].map(h => mould(ovalSection(R + .06, h, .68, .82)));
      hoops.push(mould(ovalSection(R - wall * .4, H - .4, Math.min(1.04, wall * .4), .84)));
      add("hoops", "Steamer hoops", colors.shell, mergeSimple(hoops), "shell");
    }
    const faceAt = (x: number, y: number): XYZ => {
      if (!side) return surface(x, y - 1);
      const rise = id === "bun" ? 19.6 : 17.2, v = y + (id === "bun" ? 8.9 : 7.55);
      return [...local(x, -20 * Math.sqrt(1 - (x / 20)**2 - (v / rise)**2)), z + v * k];
    };
    const eyeWidth = id === "bun" ? 2.05 : id === "bunny" ? 1.28 : 1.42;
    for (const s of [-1, 1]) {
      const [x, y, h] = faceAt(s * (id === "bunny" ? 5.2 : 5.85), 0);
      eyes.push(bead([x, y, h], [eyeWidth * k, (side ? 1.36 : 1.78) * k, (side ? eyeWidth * 1.22 : 1.45) * k]));
      if (id !== "bunny") glints.push(bead([x - .39 * k, y + (side ? -1.18 : .55) * k, h + (side ? .81 : 1.22) * k], [.5 * k, .5 * k, .5 * k]));
      const cheek = faceAt(s * (side ? 9.8 : 9.4), -2.25);
      blush.push(bead([0, 0, 0], [1.92 * k, (side ? .83 : 1.2) * k, 1.15 * k])
        .rotateZ(side ? s * .53 : 0).translate(...cheek));
    }
    if (id === "bunny") {
      for (const s of [-1, 1]) eyes.push(bead(faceAt(s * .61, -.73), [1.07 * k, .95 * k, .68 * k], -.58 * s));
    } else {
      eyes.push(cord([faceAt(-1.97, -.88), faceAt(-1, -1.82), faceAt(0, -2.03), faceAt(1, -1.82), faceAt(1.97, -.88)], .64 * k));
    }
    add("face", "Face", colors.detail, mergeSimple(eyes));
    add("blush", "Blush", colors.accent, mergeSimple(blush));
    if (glints.length) add("glints", "Eye highlights", colors.cream, mergeSimple(glints));
  }
  return expandRepeatedSculptParts(parts);
}
