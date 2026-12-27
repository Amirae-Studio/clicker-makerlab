import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import JSZip from "jszip";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import "tsx";

const { CLASSIC_COFFEE, CLASSIC_COCOA, COFFEE_MENU, COCOA_MENU, CUPS, HANDLES, pourDrink } = await import("../lib/drinks.ts");
const { buildModel } = await import("../lib/build.ts");
const { area, bounds, offset, subtract, inside, sliceMesh, intersect } = await import("../lib/geom.ts");
const { loadModels } = await import("../lib/models.ts");
const { loadIceCream } = await import("../lib/iceCreamModels.ts");
const { DEFAULT_DESIGN, migrateDesign, starterDesign } = await import("../lib/types.ts");
const { STARTER_IDS, STARTER_GROUPS, bakeCupcake, CUPCAKES, FROSTINGS } = await import("../lib/starters.ts");
const { export3mf, exportStlZip, printGroups, filamentColors } = await import("../lib/export3mf.ts");

const originalFetch = globalThis.fetch;
globalThis.fetch = async file => new Response(readFileSync("public" + file));
const models = await loadModels();
models.iceCream = await loadIceCream(starterDesign("icecream")).finally(() => { globalThis.fetch = originalFetch; });
const build = design => buildModel({ design, art: null, artGeo: null, fonts: new Map(), models, lockedOutline: null, tile: null });

// Match the 3MF writer's precision. Closed parts have two oppositely
// directed occurrences of every edge, including at the stem join.
function checkEdges(part) {
  const p = part.geo.attributes.position;
  const vertex = i => [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1000)).join(",");
  const edges = new Set();
  for (let i = 0; i < p.count; i += 3) {
    const v = [vertex(i), vertex(i + 1), vertex(i + 2)];
    for (let j = 0; j < 3; j++) {
      const a = v[j], b = v[(j + 1) % 3];
      if (!edges.delete(b + "/" + a)) edges.add(a + "/" + b);
    }
  }
  assert.equal(edges.size, 0, part.key);
}

// Check sections of the final triangles, including the inside of the post.
// From the outside in we expect lid, pocket, round boss and open cross.
function checkPocket(geo, bottom, scale = 1, mxClearance = false) {
  const rings = sliceMesh(geo, bottom + .05).sort((a, b) => Math.abs(area([b])) - Math.abs(area([a])));
  assert.equal(rings.length, 4);
  const [, opening, post, cross] = rings.map(r => bounds([r]));
  assert.ok(Math.abs(opening.w - 16.46) < .01);
  assert.ok(Math.abs(post.w - (mxClearance ? 5.025 : 5.095) * scale) < .01);
  assert.ok(Math.abs(cross.w - 4.1 * scale) < .01);
  assert.ok(Math.abs(cross.h - 4.1 * scale) < .01);
  assert.ok(Math.abs(Math.abs(area([rings[3]])) - 9.7875 * scale ** 2) < .03);
  assert.ok(Math.hypot(cross.cx - opening.cx, cross.cy - opening.cy) < .01);
  assert.equal(sliceMesh(geo, bottom + 4.17).length, 4);
  assert.equal(sliceMesh(geo, bottom + 4.22).length, 3);
  assert.equal(sliceMesh(geo, bottom + 4.4).length, 1);
  return cross;
}

test("the 3D gallery lists each active model once and retired projects still open", () => {
  assert.equal(STARTER_GROUPS[0].heading, "Food & drinks");
  const retired = ["capybara", "turtle", "axolotl"];
  const gallery = STARTER_GROUPS.flatMap(group => group.ids);
  assert.deepEqual(gallery.sort(), STARTER_IDS.filter(id => !retired.includes(id)).sort());
  for (const id of retired) {
    assert.equal(migrateDesign(JSON.parse(JSON.stringify(starterDesign(id)))).starter, id);
  }
});

for (const id of STARTER_IDS) {
  test(id + " has a sculpted, sliding top and a fitted MX base", () => {
    const d = starterDesign(id);
    const m = build(migrateDesign(JSON.parse(JSON.stringify(d))));
    assert.deepEqual(m.warnings, []);
    assert.equal(m.grown, 1);
    assert.equal(m.artMap, null);
    assert.ok(m.parts.some(p => p.key === "socket" && p.stage === "shell"));
    assert.ok(m.dims.shellH > m.dims.lidZ && m.dims.travel >= 4);
    assert.ok(area(subtract(m.lidOutline, offset(m.cavity, -d.fit.skirtGap + .04))) < .01);
    const lid = m.parts.find(p => p.key === "lid").geo;
    const { lidZ, travel, lidT } = m.dims;
    assert.ok(Math.abs(lid.boundingBox.min.z - lidZ) < .001);
    assert.ok(lidT - 4.37 >= 1.2);
    assert.ok(lidZ - travel > m.parts.find(p => p.key === "socket").geo.boundingBox.max.z);
    const cross = checkPocket(lid, lidZ, 1, d.fit.mxClearance);
    assert.ok(Math.hypot(cross.cx - m.mech[0], cross.cy - m.mech[1]) < .002);
    // Check the air space over the switch shoulders up to the plate's
    // full configured travel, including the 4 mm animation stroke.
    for (const press of [0, 2, 4, travel]) {
      const section = sliceMesh(lid, 15.2 + press);
      assert.ok(!inside(section, cross.cx + 5, cross.cy));
    }
    const top = m.parts.find(p => p.key === "sculpt-crown");
    assert.ok(new Set(top.geo.attributes.position.array.filter((_, i) => i % 3 === 2)).size >= 40);
    assert.ok(top.geo.boundingBox.max.z > m.dims.lidZ + m.dims.lidT + 1);
    for (const p of m.parts) {
      assert.ok(p.print && p.geo.attributes.position.array.every(Number.isFinite));
      checkEdges(p);
      if (p.stage === "shell" && p.key.startsWith("sculpt-")) {
        const pos = p.geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          if (pos.getZ(i) >= m.dims.lidZ - m.dims.travel)
            assert.ok(!inside(m.lidOutline, pos.getX(i), pos.getY(i)), p.key + " obstructs the button");
        }
      }
      // These slide down around the rim. Their own tests sweep them.
      if (p.stage !== "lid" || id === "burger" || id === "macaron") continue;
      const pos = p.geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        if (pos.getZ(i) <= m.dims.shellH + m.dims.travel)
          assert.ok(inside(m.cavity, pos.getX(i), pos.getY(i)), p.key + " must clear the rim on a full press");
      }
    }
    const [shell, button] = printGroups(m.parts);
    assert.equal(button.flip, false);
    assert.ok(button.parts.includes(top));
    if (id === "latte") assert.ok(shell.parts.some(p => p.key === "sculpt-handle"));
  });
}

test("moving, resizing and raising a recessed stem leaves its housing pocket intact", () => {
  const d = starterDesign("bunny");
  d.mech = { kind: "stem", auto: false, x: 2, y: -1 };
  d.shell.extra = 5;
  d.fit.capScale = 1.06;
  d.fit.skirtGap = .65;
  const m = build(migrateDesign(JSON.parse(JSON.stringify(d))));
  const lid = m.parts.find(p => p.key === "lid");
  assert.equal(m.dims.lidT, 10.6);
  assert.ok(Math.abs((bounds(m.cavity).w - bounds(m.lidOutline).w) / 2 - .65) < .01);
  const cross = checkPocket(lid.geo, m.dims.lidZ, 1.06);
  assert.ok(Math.hypot(cross.cx - 2, cross.cy + 1) < .002);
  checkEdges(lid);
  d.fit.guide = true;
  d.fit.guideDepth = 8;
  const guided = build(d);
  const moving = guided.parts.find(p => p.key === "lid");
  assert.ok(moving.geo.boundingBox.min.z - d.fit.travel > d.under.floor);
  checkEdges(moving);
  d.fit.travel = 7;
  assert.ok(build(d).warnings.some(w => w.includes("housing")));
  d.fit.autoGrow = false;
  d.mech.x = 24;
  assert.throws(() => build(d), /stem pocket/);
});

test("auto-grow retains the requested clearance and colours with the larger dome switch", () => {
  const d = starterDesign("star");
  d.shape = { ...d.shape, size: 28 };
  d.shell = { ...d.shell, wall: 5 };
  d.mech = { ...d.mech, kind: "dome" };
  d.colors.detail = "#831515";
  const m = build(migrateDesign(JSON.parse(JSON.stringify(d))));
  assert.deepEqual(m.warnings, []);
  assert.ok(m.grown > 1);
  assert.equal(m.parts.find(p => p.key === "sculpt-face").color, d.colors.detail);
  assert.ok(area(subtract(m.lidOutline, offset(m.cavity, -d.fit.skirtGap + .04))) < .01);
  // Inside corners round off during offsetting. Measure the specified
  // clearance at the tips, where the shell follows the exact outline.
  for (const axis of ["w", "h"]) {
    const gap = (bounds(m.cavity)[axis] - bounds(m.lidOutline)[axis]) / 2;
    assert.ok(Math.abs(gap - d.fit.skirtGap) < .02);
  }
});

test("both download formats keep the sculpt upright, and legacy projects retain face-down printing", async () => {
  assert.equal(migrateDesign({}).starter, null);
  assert.equal(printGroups(build(DEFAULT_DESIGN).parts)[1].flip, true);
  const m = build(starterDesign("bunny"));
  const zip = async blob => JSZip.loadAsync(await (await blob).arrayBuffer());
  const project = await zip(export3mf(m.parts, 256, 256, "Bunny"));
  const settings = await project.file("Metadata/model_settings.config").async("string");
  assert.match(settings, /Bunny ears/);
  assert.match(settings, /Switch socket/);
  const stls = await zip(exportStlZip(m.parts));
  assert.ok(stls.file("shell.stl"));
  const data = await stls.file("button-top.stl").async("nodebuffer");
  checkPocket(new STLLoader().parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.length)), 0);
  const xml = await project.file("3D/Objects/object_2.model").async("string");
  const id = settings.match(/<part id="(\d+)"[^>]*><metadata key="name" value="Button top"/)[1];
  const plate = xml.split('<object id="' + id + '"')[1].split("</mesh>")[0];
  const mesh = new BufferGeometry();
  const values = re => [...plate.matchAll(re)].flatMap(m => m.slice(1).map(Number));
  mesh.setAttribute("position", new Float32BufferAttribute(values(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"/g), 3));
  mesh.setIndex(values(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g));
  checkPocket(mesh, 0);
  checkEdges({ geo: mesh.toNonIndexed(), key: "3MF button top" });
  const z = [];
  for (let i = 84; i < data.length; i += 50) z.push(data.readFloatLE(i + 20));
  const firstLayer = z.filter(v => v < .01);
  assert.ok(firstLayer.length > 30);
  assert.ok(Math.max(...z) > 30);
});

function variant(id, options, colors) {
  const d = starterDesign(id);
  Object.assign(d.sculpt, options);
  Object.assign(d.colors, colors);
  const saved = migrateDesign(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(saved.sculpt, d.sculpt);
  const m = build(saved);
  assert.deepEqual(m.warnings, []);
  const part = name => m.parts.find(p => p.key === "sculpt-" + name);
  for (const p of m.parts) {
    if (!p.key.startsWith("sculpt-")) continue;
    checkEdges(p);
    if (p.stage !== "lid") continue;
    const pos = p.geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getZ(i) <= m.dims.shellH + m.dims.travel)
        assert.ok(inside(m.cavity, pos.getX(i), pos.getY(i)), p.key + " hits the rim");
    }
  }
  return { m, part };
}

for (const [id, menu] of [["latte", { ...CLASSIC_COFFEE, ...COFFEE_MENU }], ["cocoa", { ...CLASSIC_COCOA, ...COCOA_MENU }]]) {
  for (const [name, recipe] of Object.entries(menu)) {
    test(id + " / " + name + " keeps the cup stationary and the decorations clear of the socket", () => {
      const { sculpt, colors } = pourDrink(recipe);
      const { m, part } = variant(id, sculpt, colors);
      assert.ok(filamentColors(printGroups(m.parts)).length <= 4);
      const motif = {
        Heart: "foam", Rosetta: "foam", Tulip: "foam", Crema: "pool", Dusting: "dusting", Lattice: "lattice", Beans: "beans", Plain: "crown",
        None: "crown", Chocolate: "chocolate", Cinnamon: "cinnamon", Shavings: "flakes", Chips: "flakes", Swirl: "syrup", Wafer: "wafer",
        Daisy: "petals", Honeybee: "bee", Seedling: "sprout", Fern: "fern", Lotus: "lotus", Hills: "hills",
        Moon: "moon", Star: "star", Planet: "planet", Galaxy: "spiral", UFO: "ship", Mushrooms: "spots",
      }[id === "latte" ? sculpt.latteArt : sculpt.cocoaTopper];
      assert.equal(part(motif).stage, "lid");
      if (sculpt.saucer) assert.equal(part("saucer").stage, "shell");
      if (sculpt.mugPattern === "Stripes") assert.equal(part("pinstripes").stage, "shell");
      if (sculpt.mugPattern === "Orbit") assert.equal(part("trail").stage, "shell");
      if (sculpt.mugPattern === "Daisies") assert.equal(part("flowers").stage, "shell");
      assert.equal(part("handle").stage, "shell");
      assert.equal(!!part("saucer"), sculpt.saucer);
      assert.equal(!!part("rim"), sculpt.rim);
      assert.equal(!!part("whip"), sculpt.whip);
      assert.equal(!!part("mallows"), sculpt.mallows > 0);
      assert.equal(!!part("drips"), sculpt.mugPattern === "Drips");
      assert.equal(!!part("wafer"), /wafer/i.test(sculpt.cocoaTopper));
      assert.equal(!!part("chocolate"), sculpt.cocoaTopper.includes("Choc"));
      const [shell, button] = printGroups(m.parts);
      assert.ok(shell.parts.includes(part("handle")));
      assert.ok(button.parts.includes(part("crown")));
      for (const p of button.parts.filter(p => p.key.startsWith("sculpt-"))) {
        assert.ok(p.geo.boundingBox.min.z >= m.dims.lidZ + m.dims.lidT - .4, p.key);
      }
    });
  }
}

test("cupcake presets keep their toppings on the moving part and clear the wrapper", () => {
  const d = starterDesign("cupcake");
  assert.equal(filamentColors(printGroups(build(d).parts)).length, 4);
  for (const recipe of Object.values(CUPCAKES)) {
    const { sculpt } = bakeCupcake(recipe);
    const { part, m } = variant("cupcake", sculpt);
    assert.equal(!!part("ribbon"), sculpt.twoTone);
    assert.equal(!!part("sugar"), sculpt.cakeExtra !== "None");
    for (const p of m.parts.filter(p => p.key.startsWith("sculpt-"))) assert.equal(p.stage, "lid");
    if (sculpt.cakeTopper !== "None") {
      const topper = part("fruit") ?? part("cookie") ?? part("heart") ?? part("cane");
      assert.ok(topper.geo.boundingBox.min.z < part("icing").geo.boundingBox.max.z - 1, sculpt.cakeTopper);
    }
  }
});

test("both frosting colours cover the same surface as a single flavour at either height", () => {
  for (const frosting of FROSTINGS) for (const icingHeight of [70, 135]) {
    const options = { frosting, icingHeight, cakeExtra: "None", cakeTopper: "None" };
    const single = variant("cupcake", { ...options, twoTone: false }).part("icing").geo;
    const { part } = variant("cupcake", { ...options, twoTone: true });
    const first = part("icing").geo, second = part("ribbon").geo;
    const box = single.boundingBox;
    for (const t of [.17, .42, .78]) {
      const z = box.min.z + t * (box.max.z - box.min.z);
      const a = sliceMesh(first, z), b = sliceMesh(second, z);
      assert.ok(Math.abs(area(a) + area(b) - area(sliceMesh(single, z))) < .05);
      assert.ok(Math.abs(area(intersect(a, b))) < .01);
    }
  }
});

test("paw pads clear the fixed claws and toe beans", () => {
  const bear = variant("paw", { animal: "Bear", claws: true, pad: "Heart" });
  const dog = variant("paw", { animal: "Dog", pad: "Round" });
  assert.equal(bear.part("claws").stage, "shell");
  assert.equal(dog.part("claws"), undefined);
  assert.ok(bear.part("toes").geo.attributes.position.count > dog.part("toes").geo.attributes.position.count);
});

test("the frying pan stays on the base", () => {
  const egg = variant("egg", { pan: true, white: "Flower", yolk: 65, face: "Silly" });
  assert.equal(egg.part("pan").stage, "shell");
  assert.equal(egg.part("white").stage, "shell");
  assert.equal(egg.part("face").stage, "lid");
});

test("raised lettering follows the button or the stationary box", () => {
  const panic = variant("panic", { label: "GO!", housing: "Hex", stripes: false });
  assert.equal(panic.part("label").stage, "lid");
  assert.ok(!panic.part("stripes") && !panic.part("bolts"));
  const cat = variant("cat", { ears: "Folded", fur: "Bicolour", label: "KITTY", face: "Grumpy" });
  assert.equal(cat.part("label").stage, "shell");
  assert.equal(cat.part("markings").stage, "lid");
  assert.equal(cat.part("ears").stage, "lid");
});

test("mushroom variants retain cap clearance, name, spots and magnet pocket", () => {
  const { m, part } = variant("mushroom", { cap: "Bell", spots: 20, height: 28, accessory: "Flower", label: "BUDDY", magnet: true });
  assert.equal(part("label").stage, "shell");
  assert.equal(part("face").stage, "shell");
  assert.equal(part("accessory").stage, "lid");
  assert.ok(part("spots").geo.boundingBox.max.z > m.dims.shellH + m.dims.travel);
  assert.ok(!m.charm.length);
  const shell = m.parts.find(p => p.key === "shell").geo.attributes.position;
  const rim = [];
  for (let i = 0; i < shell.count; i++) {
    if (Math.abs(shell.getZ(i) - 2.1) < .001 && shell.getY(i) > 17) rim.push(shell.getX(i));
  }
  assert.equal(Math.round(10 * (Math.max(...rim) - Math.min(...rim))), 83);
  for (const [cap, stem, accessory] of [["Wide", "Straight", "Bow"], ["Pointed", "Tapered", "Crown"], ["Round", "Chubby", "Leaf"]]) {
    const alt = variant("mushroom", { cap, stem, accessory, face: "Sleepy", spots: 0, height: 8 });
    assert.ok(alt.part("accessory") && !alt.part("spots"));
  }
});

test("all sculpted starters export both the moving and stationary parts to STL and 3MF", async () => {
  const zip = async blob => JSZip.loadAsync(await (await blob).arrayBuffer());
  for (const id of STARTER_IDS) {
    const m = build(starterDesign(id));
    const stls = await zip(exportStlZip(m.parts));
    const project = await zip(export3mf(m.parts, 256, 256, id));
    const settings = await project.file("Metadata/model_settings.config").async("string");
    for (const [stage, file] of [["shell", "shell.stl"], ["lid", "button-top.stl"]]) {
      const data = await stls.file(file).async("nodebuffer");
      assert.ok(data.length > 84);
      assert.equal(data.length, 84 + 50 * data.readUInt32LE(80));
      for (const p of m.parts.filter(p => p.stage === stage)) assert.ok(settings.includes(p.name), p.name);
    }
  }
});

test("overhanging cap details clear the stationary rim at maximum press", () => {
  for (const [id, names] of [["mushroom", ["crown", "gills"]], ["panic", ["grip"]]]) {
    const { m, part } = variant(id, {});
    const high = Math.max(...m.parts.filter(p => p.stage === "shell").map(p => p.geo.boundingBox.max.z));
    for (const name of names) assert.ok(part(name).geo.boundingBox.min.z - m.dims.travel > high, name);
  }
});

test("Blender grips attach at both ends on every cup profile", () => {
  for (const [i, cup] of CUPS.entries()) {
    const d = starterDesign("latte");
    const handle = HANDLES[i % (HANDLES.length - 1)];
    Object.assign(d.sculpt, { cup, handle, handleTrim: true, leftHanded: !!(i % 2),
      handleWidth: i % 2 ? 80 : 130, handleReach: i % 2 ? 125 : 80 });
    const m = build(d);
    const grip = m.parts.find(p => p.key === "sculpt-handle");
    const body = m.parts.find(p => p.key === "shell");
    assert.equal(grip.color, d.colors.trim);
    checkEdges(grip);
    const h = m.dims.shellH;
    // sliceMesh counts strict crossings. Cut either side of the central
    // row of vertices, which can lie exactly on the 9.25 mm plane.
    const low = Math.max(.245 * h, Math.min(9.25, .32 * h));
    for (const z of [low - .29, low + .42, .795 * h - .29, .795 * h + .42]) {
      const contact = intersect(sliceMesh(body.geo, z), sliceMesh(grip.geo, z));
      assert.ok(area(contact) > 1, cup + " / " + handle + " join at " + z);
    }
  }
});

test("a thin cup handle stays outside the button path", () => {
  const d = starterDesign("latte");
  d.shell.wall = 1.2;
  d.fit.skirtGap = .2;
  const m = build(d);
  const p = m.parts.find(p => p.key === "sculpt-handle").geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    if (p.getZ(i) >= m.dims.lidZ - m.dims.travel)
      assert.ok(!inside(m.lidOutline, p.getX(i), p.getY(i)));
  }
});

test("the solid floor surrounds the socket and preserves the feet", () => {
  const d = starterDesign("macaron");
  d.fit.mxClearance = true;
  d.under.feet = true;
  const hollow = build(d);
  assert.equal(hollow.dims.floorZ, d.under.floor);
  d.shell.fill = true;
  const filled = build(d);
  const part = (m, key) => m.parts.find(p => p.key === key);
  const section = (m, key, z) => sliceMesh(part(m, key).geo, z);
  checkEdges(part(filled, "shell"));
  assert.deepEqual(section(filled, "shell", .51), section(hollow, "shell", .51));
  assert.deepEqual(filled.feet, hollow.feet);
  for (const z of [5.1, 11.2]) {
    const deck = section(filled, "shell", z);
    assert.ok(inside(deck, 14, 0));
    assert.ok(!inside(deck, ...filled.mech));
    assert.ok(!inside(section(hollow, "shell", z), 14, 0));
  }
  assert.ok(!inside(section(filled, "shell", filled.dims.floorZ + .1), 14, 0));
  assert.deepEqual(part(filled, "socket").geo.attributes.position.array, part(hollow, "socket").geo.attributes.position.array);
});

test("the loop has a through slot and only sloping or bed-supported lower faces", () => {
  for (const [id, lift] of [["bunny", 0], ["latte", .6], ["paw", 1], ["heart", 1]]) {
    const d = starterDesign(id);
    Object.assign(d.charm, { on: true, angle: 90, lift });
    const m = build(d);
    const loop = m.parts.find(p => p.key === "charm");
    const shell = m.parts.find(p => p.key === "shell");
    checkEdges(loop);
    const { position: p, normal: n } = loop.geo.attributes;
    let slopes = 0;
    for (let i = 0; i < p.count; i += 3) {
      if (n.getZ(i) >= -.001) continue;
      const z = Math.max(p.getZ(i), p.getZ(i + 1), p.getZ(i + 2));
      if (z < .001) continue;
      assert.ok(n.getZ(i) >= -Math.SQRT1_2 - .001, id);
      slopes++;
    }
    if (lift) assert.ok(slopes > 0);
    assert.ok(loop.geo.boundingBox.min.z >= 0);
    const z = loop.geo.boundingBox.max.z - .7;
    const tab = sliceMesh(loop.geo, z), base = sliceMesh(shell.geo, z);
    assert.equal(tab.length, 2);
    assert.ok(area(intersect(tab, base)) > 1, id + " attaches to shell");
    assert.ok(!m.notes.some(note => note.includes("needs a little support")));
  }
});

test("projects saved with an accent band or cover skirt open without them", () => {
  const saved = JSON.parse(JSON.stringify(DEFAULT_DESIGN));
  Object.assign(saved.shell, { band: true, bandHeight: 4, skirt: true });
  saved.colors.band = "#123456";
  saved.fit.guide = false;
  const d = migrateDesign(saved);
  assert.deepEqual(Object.keys(d.shell).sort(), Object.keys(DEFAULT_DESIGN.shell).sort());
  assert.deepEqual(Object.keys(d.colors).sort(), Object.keys(DEFAULT_DESIGN.colors).sort());
  assert.ok(d.fit.guide, "a skirted button stood above its shell, so it opens as the raised type");
  assert.ok(!build(d).parts.some(p => p.key === "band" || p.key === "skirt"));
  assert.equal(saved.shell.skirt, true, "the file's own data is left alone");
  saved.shell.skirt = false;
  assert.equal(migrateDesign(saved).fit.guide, false);
});
