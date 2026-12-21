import * as THREE from "three";
import type { Part } from "./build";
import type { Design } from "./types";
import type { Collectible } from "./starters";
import { bounds, circle, extrude, fromPoints, mergeSimple, offset, solid, union, type Paths } from "./geom";
import { bead, cord, mould, ovalSection, tau, turned, type XY, type XYZ } from "./sculptPrimitives";
import { lettering } from "./lettering";

type Mesh = THREE.BufferGeometry;
type Paint = (key: string, name: string, color: string, ...pieces: Mesh[]) => void;
const sides = [-1, 1];
const radial = (n: number, f: (a: number, i: number) => Mesh) => Array.from({ length: n }, (_, i) => f((tau * i) / n, i));
const oval = (x: number, y: number, z: number, w: number, d: number, h: number, a = 0) =>
  bead([0, 0, 0], [w, d, h]).rotateZ(a).translate(x, y, z);
const hoop = (radius: number, z: number, w: number, h = w) => mould(ovalSection(radius, z, w, h));
const droplet = (x: number, y: number, z: number, r: number) => bead([x, y, z], [r, r, r]);
const ellipse = (x: number, y: number, w: number, h: number, a: number) =>
  fromPoints([
    Array.from({ length: 96 }, (_, i): XY => {
      const u = w * Math.cos((i * tau) / 96),
        v = h * Math.sin((i * tau) / 96);
      return [x + u * Math.cos(a) - v * Math.sin(a), y + v * Math.cos(a) + u * Math.sin(a)];
    }),
  ]);

// Feet, gills and lily pads grow from the stationary shell. The round
// bore is established before these additions, leaving the slide unchanged.
export function collectibleOutline(id: Collectible, R: number, base: Paths) {
  const join = (paths: Paths) => solid(offset(offset(union(base, paths), 0.095 * R), -0.095 * R));
  switch (id) {
    case "capybara":
      return circle(0, 0, 1.34 * R, 192);
    case "turtle":
      return join([
        ...circle(0, -1.49 * R, 0.52 * R, 96),
        ...sides.flatMap(i => [
          ...ellipse(i * 1.02 * R, -0.66 * R, 0.56 * R, 0.28 * R, -i * 0.78),
          ...ellipse(i * 0.86 * R, 0.76 * R, 0.41 * R, 0.26 * R, i * 0.85),
        ]),
      ]);
    case "frog":
      return fromPoints([
        Array.from({ length: 240 }, (_, i): XY => {
          const a = (i * tau) / 240;
          const r = R * (1.27 + 0.045 * Math.cos(9 * a) - 0.19 * Math.exp(-80 * (a - 2.45) ** 2));
          return [r * Math.cos(a), r * Math.sin(a)];
        }),
      ]);
    case "duck":
      return circle(0, 0, 1.19 * R, 192);
    case "axolotl":
      return join(
        sides.flatMap(i => [-1, 0, 1].flatMap(j => ellipse(i * 1.13 * R, j * 0.51 * R, 0.48 * R, 0.235 * R, i * j * 0.68))),
      );
    case "ghost":
      return fromPoints([
        Array.from({ length: 200 }, (_, i): XY => {
          const a = (i * tau) / 200,
            r = R * (1.11 + 0.062 * Math.cos(10 * a));
          return [r * Math.cos(a), r * Math.sin(a)];
        }),
      ]);
  }
}

export function collectibleProfile(id: Collectible, H: number, wall: number) {
  return (_x: number, _y: number, z: number) => {
    const t = z / H,
      round = Math.sin(Math.PI * t);
    switch (id) {
      case "duck":
        return -Math.max(0, wall - 1.2) * (1 - t) + 0.85 * Math.exp(-((z - 2.5) ** 2));
      case "capybara":
        return 1.4 * round;
      case "turtle":
        return 1.45 * round - 0.65 * (1 - t);
      case "ghost":
        return 0.9 * Math.cos(2 * Math.PI * t);
      case "frog":
        return 0.7 * round + 0.55 * Math.exp(-((z - 3) ** 2));
      default:
        return 0.85 * round;
    }
  };
}

// Model the moving parts in a 20 mm radius frame and the fixed parts in
// the same units relative to the rim. Scaling never changes the MX socket.
function studio(d: Design, radius: number, top: number, H: number) {
  const k = radius / 20;
  const parts: Part[] = [];
  const painter =
    (stage: "shell" | "lid"): Paint =>
    (key, name, color, ...pieces) => {
      if (!pieces.length) return;
      const geo = mergeSimple(pieces)
        .scale(k, k, k)
        .translate(0, 0, stage === "shell" ? H : top - 0.25);
      parts.push({ key: "sculpt-" + key, name, color, geo, stage, print: true });
    };
  return {
    parts,
    lid: painter("lid"),
    base: painter("shell"),
    d,
    c: d.colors,
    s: d.sculpt,
    R: 20 + (d.fit.skirtGap + d.shell.wall) / k,
    k,
    h: H / k,
  };
}
type Studio = ReturnType<typeof studio>;

// A moulded head has a short straight skirt and a rounded dome; moving
// details attach to its curved surface instead of a front-facing plane.
function dome(r: number, rise: number, skirt = 0) {
  const rings = Array.from({ length: 46 }, (_, i): XY => {
    const a = (i * Math.PI) / 92;
    return [r * Math.cos(a), skirt + rise * Math.sin(a)];
  });
  return turned([[0, 0], ...(skirt ? [[r, 0] as XY] : []), ...rings, [0, skirt + rise]]);
}

function eyes({ s, c, d }: Studio, paint: Paint, centres: XYZ[], radius: number, tilt: number) {
  if (s.face === "None") return;
  const pupils: Mesh[] = [],
    glints: Mesh[] = [];
  for (const [x, y, z] of centres) {
    const place = (g: Mesh) =>
      g
        .rotateX(-tilt)
        .rotateZ(Math.sign(x) * 0.23)
        .translate(x, y, z);
    if (s.face === "Sleepy") {
      pupils.push(
        place(
          cord(
            [
              [-radius, 0, 0.18],
              [0, 0, -0.55],
              [radius, 0, 0.18],
            ],
            0.52,
          ),
        ),
      );
      continue;
    }
    const r = radius * (s.face === "Excited" ? 1.22 : s.face === "Shy" ? 0.79 : 1);
    pupils.push(place(oval(0, 0, 0, r, 1.26, r * 1.13)));
    if (s.face !== "Minimal") glints.push(place(droplet(-r * 0.27, -1.12, r * 0.37, Math.max(0.43, r * 0.29))));
    if (s.face === "Grumpy")
      pupils.push(
        place(
          cord(
            [
              [-1.7, 0.36, 2.6 - Math.sign(x) * 0.62],
              [0, 0.32, 2.6],
              [1.7, 0.36, 2.6 + Math.sign(x) * 0.62],
            ],
            0.52,
          ),
        ),
      );
  }
  paint("face", "Eyes", c.detail, ...pupils);
  paint("glints", "Catchlights", d.starter === "ghost" ? c.lid : c.cream, ...glints);
}

function smile({ s, c }: Studio, paint: Paint, at: (x: number, v: number) => XYZ, w: number) {
  if (s.face === "None" || s.face === "Minimal") return;
  if (s.face === "Excited") {
    paint("mouth", "Open smile", c.detail, bead(at(0, 0), [1.95, 1.25, 1.85]));
    return;
  }
  const curve = s.face === "Grumpy" ? -1 : 1;
  paint(
    "mouth",
    "Smile",
    c.detail,
    cord(
      [-1, -0.6, 0, 0.6, 1].map(t => at(t * w, curve * t * t * 1.25)),
      0.57,
    ),
  );
  if (s.face === "Silly") paint("tongue", "Tongue", c.accent, bead(at(0.25, -1.18), [1.18, 1.35, 1.42]));
}

function sparkle(size: number) {
  const path = fromPoints([
    Array.from({ length: 8 }, (_, i): XY => {
      const r = i % 2 ? 0.39 : 1;
      return [r * Math.cos((i * tau) / 8), 1.22 * r * Math.sin((i * tau) / 8)];
    }),
  ]);
  return extrude(path, 1.9, -0.85, 0.12)!
    .scale(size, size, 1)
    .rotateX(Math.PI / 2);
}

function crown() {
  const peak = (a: number) => 4.2 * (0.5 + 0.5 * Math.cos(6 * a)) ** 2;
  return [
    mould(
      [
        [5, 0],
        [6.4, 0],
        [7, 4],
        [5.65, 4],
      ],
      144,
      (r, z, a) => [r, z ? z + peak(a) : 0],
    ),
    hoop(5.85, 0.6, 0.85),
    ...radial(6, a => droplet(6.35 * Math.cos(a), 6.35 * Math.sin(a), 8, 1.04)),
  ];
}

function pumpkin(scale: number, centre: XYZ) {
  return radial(8, a =>
    oval(3.45, 0, 0, 3.55, 2.73, 5.55)
      .rotateZ(a)
      .scale(scale, scale, scale)
      .translate(...centre),
  );
}

function hat({ lid, c }: Studio, style: Design["sculpt"]["hat"], peak: number) {
  if (style === "None") return;
  const place = (m: Mesh) => m.rotateY(-0.24).translate(-4, 1.5, peak - 2.1);
  if (style === "Pumpkin") {
    lid("hat", "Pumpkin bonnet", c.cream, ...pumpkin(1, [0, 0, 3]).map(place));
    lid(
      "hat-stem",
      "Pumpkin stem",
      c.trim,
      place(
        cord(
          [
            [0, 0, 7],
            [0, 0, 9],
            [1.3, 0, 10],
          ],
          1.2,
        ),
      ),
    );
  } else if (style === "Witch") {
    const cone = turned([
      [0, 0],
      [7.9, 0],
      [7.3, 2],
      [6, 5],
      [4.7, 8],
      [3.6, 10.5],
      [2.6, 12.5],
      [1.65, 14],
      [0.9, 15],
      [0, 15.6],
    ]);
    const p = cone.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const bend = Math.max(0, (p.getZ(i) - 8) / 7.6);
      p.setXYZ(i, p.getX(i) - 5 * bend * bend, p.getY(i), p.getZ(i) - 3 * bend * bend);
    }
    cone.computeVertexNormals();
    lid("hat", "Crooked witch hat", c.trim, place(oval(0, 0, 0, 11.5, 10.6, 1.7)), place(cone));
    lid("ribbon", "Hat ribbon", c.cream, place(hoop(6.67, 3.45, 0.81, 1.48)));
    lid("buckle", "Golden buckle", c.extra, place(sparkle(2.15).translate(0, -7.25, 3.45)));
  } else {
    const sailor = style === "Sailor";
    lid(
      "hat",
      style + " hat",
      sailor ? c.cream : c.shell,
      place(
        turned(
          sailor
            ? [
                [0, 0],
                [7, 0],
                [8.5, 4.5],
                [8.3, 5],
                [7.4, 5],
                [7.1, 4],
                [6, 5.2],
                [4, 6],
                [0, 6.5],
              ]
            : [
                [0, 0],
                [10, 0],
                [10, 1.25],
                [7, 2.3],
                [6.5, 6],
                [5.9, 6.7],
                [0, 7],
              ],
        ),
      ),
    );
    lid("ribbon", "Hat ribbon", sailor ? c.shell : c.cream, place(hoop(sailor ? 7.45 : 6.65, 2.85, 0.7, 1)));
    lid("badge", "Hat button", c.trim, place(droplet(0, -7.4, 3.1, 1.35)));
  }
}

function capybara(o: Studio) {
  const { base, lid, R, k, h, c, s } = o;
  const r = 1.34 * R,
    f = Math.min(1, h / 21);
  const front = (x: number, z: number) => -Math.sqrt((r + (1.4 * Math.sin((-z * Math.PI) / h)) / k) ** 2 - x * x);
  const muzzleZ = -0.53 * h;
  base("brow", "Rounded brow", c.shell, hoop((r + R) / 2, -0.45, (r - R) / 2 + 0.1, 3.8));
  base("ears", "Round ears", c.shell, ...sides.map(i => oval(i * (r - 1.9), 0.5, 2.8, 4.85, 3.85, 6.5)));
  base("inner-ears", "Ear centres", c.trim, ...sides.map(i => oval(i * (r - 1.75), -2.6, 3.5, 2.85, 1.35, 3.8)));
  base("muzzle", "Velvet muzzle", c.trim, oval(0, front(0, muzzleZ) + 0.3, muzzleZ, 10, 3.35, 6.1 * f));
  base(
    "nose",
    "Nostrils",
    c.detail,
    ...sides.map(i => oval(i * 2.25, front(0, muzzleZ) - 2.85, muzzleZ + 1.42 * f, 0.95, 0.73, 1.1 * f)),
  );
  const eyeZ = -0.31 * h;
  eyes(
    o,
    base,
    sides.map(i => [i * 12, front(12, eyeZ), eyeZ]),
    1.58 * f,
    0,
  );
  if (s.face !== "None") {
    base(
      "blush",
      "Cheeks",
      c.accent,
      ...sides.map(i => oval(i * 15, front(15, -h * 0.48), -h * 0.48, 2.6, 0.95, 1.15 * f, i * 0.5)),
    );
    smile(o, base, (x, v) => [x, front(0, muzzleZ) - 2.77 + 0.016 * x * x, muzzleZ + (-2 + v) * f], 2.45);
  }
  base(
    "paws",
    "Tucked paws",
    c.shell,
    ...sides.map(i => oval(i * 13, front(13, -h * 0.82), -h * 0.81, 4.3, 3.3, 3.85 * f, i * 0.55)),
  );
  const fruit = s.topper === "Orange";
  lid("crown", "Topper base", c.lid, dome(19.98, fruit ? 15 : 5.4, 1));
  if (fruit) {
    lid(
      "stem",
      "Mandarin stem",
      c.trim,
      cord(
        [
          [0, 0, 15],
          [0, 0, 17],
          [0.6, 0.2, 18.3],
        ],
        1.16,
      ),
    );
    lid(
      "leaf",
      "Mandarin leaves",
      c.extra,
      bead([6, 0, 16.65], [6.75, 3.25, 1.55], 0.17).rotateZ(0.32),
      bead([-3.6, 1.5, 16.55], [4.67, 2.2, 1.35], -0.22).rotateZ(-0.21),
    );
    lid(
      "vein",
      "Leaf rib",
      c.cream,
      cord(
        [
          [1.1, 0.4, 18],
          [4.5, 1.5, 18.48],
          [8.1, 2.8, 17.55],
        ],
        0.46,
      ),
    );
  } else if (s.topper === "Mushroom") {
    lid("stem", "Mushroom stem", c.cream, oval(0, 0, 9, 9.2, 9.2, 7.8));
    lid("cap", "Spotted cap", c.lid, oval(0, 0, 16.5, 15.6, 15.6, 7.8));
    lid("spots", "Spots", c.cream, droplet(0, 0, 23, 3), ...radial(6, a => oval(11, 0, 21.6, 2.75, 2.5, 1.35).rotateZ(a)));
  } else if (s.topper === "Hat") {
    lid(
      "hat",
      "Sun hat",
      c.lid,
      turned([
        [0, 3],
        [14, 3],
        [16, 5],
        [12, 6],
        [11, 13],
        [10, 14],
        [0, 14],
      ]),
    );
    lid("ribbon", "Hat band", c.extra, hoop(11.6, 8, 0.72, 1.5));
  } else {
    const duck = s.topper === "Duck",
      frog = s.topper === "Frog";
    lid(
      "mini",
      "Little companion",
      c.lid,
      oval(0, 0, 11, 13.2, 12, 10.5),
      ...sides.map(i =>
        frog
          ? droplet(7 * i, -4, 18.2, 5)
          : duck
            ? bead([1.4 * i, 0, 20], [2, 2, 3.6], i * 0.52)
            : oval(10.2 * i, 0, 18.2, 3, 3, 3.5),
      ),
    );
    const eyeY = frog ? -8.5 : -10.5,
      eyeZ = frog ? 19 : 14;
    lid("mini-eyes", "Companion eyes", c.detail, ...sides.map(i => droplet(i * (frog ? 7 : 5), eyeY, eyeZ, 1.28)));
    if (!frog)
      lid("mini-snout", duck ? "Little beak" : "Little muzzle", c.extra, oval(0, -11.5, 11, 4.8, 2.9, duck ? 1.8 : 3.1));
    else
      lid(
        "mini-smile",
        "Frog smile",
        c.detail,
        cord(
          [
            [-3, -11.3, 13],
            [0, -12, 12],
            [3, -11.3, 13],
          ],
          0.6,
        ),
      );
    if (!duck && !frog) lid("mini-nose", "Tiny nose", c.detail, ...sides.map(i => droplet(i * 1.1, -14, 11.7, 0.65)));
  }
}

function turtle(o: Studio) {
  const { base, lid, R, c, s } = o;
  const y = -1.49 * R;
  const head = R * 0.49;
  base("head", "Turtle head", c.shell, oval(0, y, -0.3, head, head, head * 0.96));
  const face = (x: number, v: number): XYZ => {
    const angle = 0.78 + v / head,
      l = Math.sqrt(head * head - x * x);
    return [x, y - l * Math.cos(angle), -0.3 + 0.96 * l * Math.sin(angle)];
  };
  eyes(
    o,
    base,
    sides.map(i => face(4.6 * i, 0)),
    1.54,
    0.78,
  );
  smile(o, base, (x, v) => face(x, v - 2.3), 1.86);
  if (s.face !== "None") base("blush", "Cheeks", c.accent, ...sides.map(i => bead(face(i * 6.8, -2.4), [1.56, 1.18, 1.04])));
  base(
    "flippers",
    "Four flippers",
    c.shell,
    ...sides.flatMap(i => [
      oval(i * 1.13 * R, -0.75 * R, -0.3, 0.4 * R, 0.235 * R, 4.8, -i * 0.78),
      oval(i * 0.94 * R, 0.85 * R, -0.3, 0.29 * R, 0.22 * R, 4.3, i * 0.85),
    ]),
  );
  base(
    "scales",
    "Flipper markings",
    c.trim,
    ...sides.flatMap(i => [
      oval(i * 1.18 * R, -0.8 * R, 4.12, 2.1, 1.47, 0.82, -i * 0.78),
      droplet(i * 1.31 * R, -0.86 * R, 3.25, 1.15),
      oval(i * 0.98 * R, 0.9 * R, 3.7, 1.85, 1.32, 0.75, i * 0.85),
    ]),
  );
  const fruit = s.fruit;
  const rise = fruit === "Strawberry" ? 17 : 14;
  lid("crown", fruit + " shell", c.lid, dome(20, rise, 1));
  lid("rind", "Shell edging", fruit === "Watermelon" ? c.extra : c.trim, hoop(18.53, 2, 1.43, 1.9));
  // Rotate each seed onto the tangent of the fruit dome.
  const skin = (r: number, a: number, mesh: Mesh) =>
    mesh
      .rotateY(Math.atan2(rise * r, 20 * Math.sqrt(400 - r * r)))
      .translate(r, 0, 1 + rise * Math.sqrt(1 - (r * r) / 400))
      .rotateZ(a);
  if (fruit === "Kiwi") lid("core", "Kiwi heart", c.extra, oval(0, 0, rise, 6, 6, 1.85));
  if (fruit === "Strawberry" || fruit === "Orange") {
    lid(
      "leaves",
      "Leaf rosette",
      c.trim,
      ...radial(fruit === "Orange" ? 2 : 6, a => bead([4.2, 0, rise + 0.45], [5.5, 2.4, 1.38], 0.24).rotateZ(a + 0.28)),
    );
    lid(
      "stalk",
      "Fruit stem",
      c.trim,
      cord(
        [
          [0, 0, rise],
          [0, 0, rise + 2.4],
          [1.2, 0, rise + 4],
        ],
        1.25,
      ),
    );
  }
  if (!s.pattern) return;
  if (fruit === "Orange") {
    lid(
      "segments",
      "Citrus segments",
      c.extra,
      ...radial(8, a =>
        cord(
          [4, 7, 10, 13, 16, 18.6, 19.5].map(r => [
            r * Math.cos(a),
            r * Math.sin(a),
            1 + rise * Math.sqrt(1 - (r * r) / 400),
          ]),
          0.63,
        ),
      ),
    );
  } else {
    const kiwi = fruit === "Kiwi";
    const rows = kiwi ? [8, 12.8] : fruit === "Strawberry" ? [10, 14.6, 18.25] : [5.1, 11.6, 17.25];
    lid(
      "seeds",
      "Fruit seeds",
      fruit === "Strawberry" ? c.extra : c.detail,
      ...rows.flatMap((r, j) =>
        radial(kiwi ? 13 : Math.round(r * 0.73), a =>
          skin(r, a + 0.43 * j, oval(0, 0, 0, kiwi ? 1.35 : 1.62, kiwi ? 0.67 : 0.89, 0.8)),
        ),
      ),
    );
  }
}

function frog(o: Studio) {
  const { c, s, base, lid, R } = o;
  const skin = (x: number, y: number): XYZ => [x, y, 1 + 14 * Math.sqrt(Math.max(0, 1 - (x * x + y * y) / 400))];
  lid("crown", "Frog head", c.lid, dome(20, 14, 1), ...sides.map(i => oval(10 * i, 3.1, 11.5, 7.25, 7.25, 8.65)));
  lid("sclera", "Eye cushions", c.cream, ...sides.map(i => oval(10 * i, -1, 14.85, 5.25, 4.1, 5.5)));
  eyes(
    o,
    lid,
    sides.map(i => [10 * i, -4.12, 17.62]),
    2.72,
    0.62,
  );
  if (s.face !== "None") {
    smile(o, lid, (x, v) => skin(x, -14.1 + v * 1.65), 4.8);
    if (s.tongue && !["Silly", "Minimal"].includes(s.face))
      lid("tongue", "Tongue", c.accent, bead(skin(0, -15.45), [1.55, 1.66, 1.84]));
    lid("nose", "Nose dots", c.detail, ...sides.map(i => bead(skin(1.85 * i, -8.4), [0.6, 0.7, 0.68])));
    if (s.cheeks)
      lid("blush", "Rosy cheeks", c.accent, ...sides.map(i => bead(skin(i * 10.25, -10.4), [2.85, 1.65, 1.38], i * 0.5)));
  }
  if (s.crown) {
    lid("diadem", "Little crown", c.trim, ...crown().map(g => g.scale(0.79, 0.79, 0.79).translate(0, 6.5, 13.1)));
    lid("jewel", "Crown jewel", c.extra, droplet(0, 1.4, 16.35, 1.42));
  }
  base("veins", "Lily pad veins", c.lid, ...radial(9, a => oval(R * 1.15, 0, -0.03, R * 0.132, 0.48, 0.48).rotateZ(a)));
  if (s.lotus) {
    const x = R * 0.91,
      y = -R * 0.82;
    base(
      "lotus",
      "Water lily",
      c.accent,
      ...radial(7, a => bead([2.7, 0, 1.05], [3.28, 1.87, 1.55], -0.34).rotateZ(a).translate(x, y, 0)),
    );
    base("pollen", "Lily centre", c.trim, droplet(x, y, 1.8, 2.6));
  }
}

function duck(o: Studio) {
  const { R, h, k, s, c, base, lid } = o;
  base("rim", "Porcelain tub rim", c.cream, hoop(R * 1.11, -0.1, 0.093 * R, 1.65));
  base("foot", "Tub foot", c.shell, hoop(R * 1.19, -h + 2.25 / k, 0.98, 1.18));
  // A trail of bubbles in relief follows the taper below the rolled lip.
  base(
    "foam",
    "Bubble relief",
    c.cream,
    ...[
      [-0.48, 0.63, 1.12],
      [-0.26, 0.47, 2.2],
      [0.04, 0.61, 1.62],
      [0.26, 0.36, 1.08],
      [0.46, 0.53, 2.6],
    ].map(([a, v, r]) => {
      const radius = 1.19 * R - (Math.max(0, o.d.shell.wall - 1.2) * v) / k;
      return oval(0, -radius, -v * h, r, 0.8, r).rotateZ(a);
    }),
  );
  const z = s.water / k;
  lid("crown", "Bath water", c.extra, dome(20, 2, z));
  lid(
    "body",
    "Duckling",
    c.lid,
    oval(0, 0.75, z + 6.5, 15, 14.7, 6.95),
    oval(0, -1.84, z + 16, 13.95, 13.45, 12.85),
    ...sides.map(i => bead([i * 12.6, -0.3, z + 7.5], [4.7, 9.3, 5.2], i * 0.24)),
  );
  lid("tail", "Tail feathers", c.lid, ...sides.map(i => bead([i * 2.4, 13.2, z + 9.1], [4, 4.9, 6.4], i * 0.23)));
  eyes(
    o,
    lid,
    sides.map(i => [i * 6.35, -13.55, z + 18.7]),
    1.78,
    0.25,
  );
  if (s.face !== "None")
    lid("blush", "Cheeks", c.accent, ...sides.map(i => oval(i * 9.57, -11.4, z + 15.8, 2.13, 0.88, 1.26, i * 0.7)));
  const w = s.bill === "Pout" ? 3.75 : 5.78;
  const open = s.bill === "Quack";
  lid(
    "beak",
    "Upper and lower bill",
    c.trim,
    oval(0, -15.6, z + 15.35, w, 4.1, 1.7),
    oval(0, -15.55, z + (open ? 12.4 : 14.1), w * 0.91, 3.68, 1.36),
  );
  lid(
    "nostrils",
    "Bill details",
    c.detail,
    ...sides.map(i => droplet(i * 1.5, -17, z + 16.77, 0.45)),
    ...(open ? [oval(0, -16.7, z + 13.97, 3.6, 2.4, 1.15)] : []),
  );
  if (s.hat === "None")
    lid(
      "tuft",
      "Feather tufts",
      c.lid,
      bead([1.8, 0, z + 28], [2.2, 2.3, 3.6], 0.55),
      bead([-1.35, 0, z + 28], [2.12, 2.25, 3.1], -0.22),
    );
  else hat(o, s.hat, z + 28.85);
  const bubbles = Array.from({ length: s.bubbles }, (_, i) => {
    const a = -1.6 + i * 2.4,
      r = [2.85, 1.65, 2.16, 1.3][i % 4];
    return droplet((19.62 - r) * Math.cos(a), (19.62 - r) * Math.sin(a), z + 1.38 + 0.35 * r, r);
  });
  lid("bubbles", "Soap bubbles", c.cream, ...bubbles);
}

function axolotl(o: Studio) {
  const { R, s, c, base, lid } = o;
  const face = (x: number, y: number): XYZ => [x, y, 3 + 15 * Math.sqrt(1 - (x * x + y * y) / 400)];
  lid("crown", "Axolotl head", c.lid, dome(20, 15, 3));
  eyes(
    o,
    lid,
    sides.map(i => face(i * 8, -11)),
    2.03,
    0.85,
  );
  smile(o, lid, (x, v) => face(x, -14 + 0.7 * v), 3.35);
  if (s.face !== "None")
    lid("blush", "Pink cheeks", c.accent, ...sides.map(i => bead(face(i * 11, -12), [2.48, 1.56, 1.35], i * 0.53)));
  if (s.freckles)
    lid(
      "spots",
      "Constellation freckles",
      c.trim,
      ...sides.flatMap(i =>
        [
          [5, -6, 0.63],
          [8, -4, 0.83],
          [10, -6.7, 0.48],
          [3, -3, 0.45],
        ].map(([x, y, r]) => droplet(...face(i * x, y), r)),
      ),
    );
  const petals: Mesh[] = [],
    ribs: Mesh[] = [];
  for (const i of sides)
    for (const j of [-1, 0, 1]) {
      const place = (g: Mesh) => g.rotateZ((i < 0 ? Math.PI : 0) + i * j * 0.68).translate(i * 1.13 * R, j * 0.51 * R, 0);
      const length = R * 0.43;
      petals.push(place(oval(length * 0.39, 0, 0.05, length * 0.66, R * 0.193, 5.6)));
      ribs.push(place(bead([length * 0.4, 0, 5.1], [length * 0.53, 1.05, 1.1], -0.03)));
      if (s.gills !== "Petal")
        for (const side of sides)
          for (let n = 0; n < 3; n++) {
            const feather = s.gills === "Feathery";
            const x = (0.08 + 0.33 * n) * length,
              y = side * (feather ? 2.55 : 3.4);
            petals.push(place(oval(x, y, 1.6, feather ? 3.7 : 2.57, feather ? 1.52 : 2.53, 3.15, side * 0.98)));
            if (feather) ribs.push(place(oval(x, side * 2, 4.34, 2.65, 0.65, 0.74, side * 0.97)));
          }
    }
  base("fins", "Six external gills", c.trim, ...petals);
  base("fronds", "Gill highlights", c.accent, ...ribs);
  if (s.label.trim()) {
    const plate = lettering(s.label, 23, 5.8);
    if (plate) {
      const y = -R - 0.85 / o.k;
      const p = plate.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const a = p.getX(i) / -y;
        p.setXYZ(i, (-y + p.getZ(i)) * Math.sin(a), (y - p.getZ(i)) * Math.cos(a), p.getY(i) - o.h * 0.5);
      }
      plate.computeVertexNormals();
      base("label", "Name", c.extra, plate);
    }
  }
}

function ghost(o: Studio) {
  const { s, c, R, base } = o;
  // Keep the lowest scallop above the rim through a 4 mm stroke even
  // when the user shrinks the ghost. Extend the cylindrical skirt only.
  const lift = Math.max(0, 5.1 / o.k - 5.41);
  const lid: Paint = (key, name, color, ...pieces) => o.lid(key, name, color, ...pieces.map(g => g.translate(0, 0, lift)));
  o.lid("crown", "Ghost", c.lid, dome(20, 17, 9 + lift));
  const front = (x: number, z: number): XYZ => [x, -Math.sqrt(400 * (1 - (Math.max(0, z - 9) / 17) ** 2) - x * x), z];
  eyes(
    o,
    lid,
    sides.map(i => front(i * 7.35, 13.5)),
    2.12,
    0.31,
  );
  smile(o, lid, (x, v) => front(x, 10 + v), 2.25);
  if (s.face !== "None")
    lid("blush", "Blush", c.accent, ...sides.map(i => oval(...front(i * 11, 10.6), 2.4, 1.1, 1.32, i * 0.6)));
  // A scalloped hem returns into the skirt, above the stationary rim.
  lid(
    "hem",
    "Floating hem",
    c.lid,
    mould(ovalSection(18.2, 7.55, 2.45, 1.46), 200, (r, z, a) => [r + 0.44 * Math.cos(10 * a), z + 0.68 * Math.cos(10 * a)]),
  );
  lid("arms", "Waving arms", c.lid, ...sides.map(i => bead([i * 17, -10, 12], [4.05, 3.65, 6.4], i * 0.68)));
  hat(o, s.hat, 26 + lift);
  if (s.pumpkin) {
    const centre: XYZ = [-16, -14, 10.3];
    lid("pumpkin", "Little pumpkin", c.cream, ...pumpkin(0.78, centre));
    lid(
      "stem",
      "Pumpkin stalk",
      c.trim,
      cord(
        [
          [-16, -14, 13.55],
          [-16, -14, 15.3],
          [-15.25, -14, 16.3],
        ],
        0.86,
      ),
    );
  }
  base(
    "stars",
    "Twinkles",
    c.extra,
    ...[-2, -1, 0, 1, 2].map(i => {
      const a = (i * tau) / 20,
        v = i % 2 ? 0.54 : 0.34;
      const r = R * (1.11 - 0.062 * Math.cos(10 * a)) + (0.9 * Math.cos(tau * v)) / o.k;
      return sparkle(i % 2 ? 1.84 : 2.72)
        .translate(0, -r, -o.h * v)
        .rotateZ(a);
    }),
  );
}

export function sculptCollectible(id: Collectible, lid: Paths, top: number, H: number, d: Design) {
  const o = studio(d, bounds(lid)!.w / 2, top, H);
  ({ capybara, turtle, frog, duck, axolotl, ghost })[id](o);
  return o.parts;
}
