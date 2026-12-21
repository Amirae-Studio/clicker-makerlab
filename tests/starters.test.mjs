import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import JSZip from "jszip";
import { BufferGeometry, Float32BufferAttribute } from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import "tsx";

const { buildModel } = await import("../lib/build.ts");
const { area, bounds, offset, subtract, inside, sliceMesh } = await import("../lib/geom.ts");
const { loadModels } = await import("../lib/models.ts");
const { DEFAULT_DESIGN, migrateDesign, starterDesign } = await import("../lib/types.ts");
const { STARTER_IDS } = await import("../lib/starters.ts");
const { export3mf, exportStlZip, printGroups } = await import("../lib/export3mf.ts");

const originalFetch = globalThis.fetch;
globalThis.fetch = async file => new Response(readFileSync("public" + file));
const models = await loadModels().finally(() => { globalThis.fetch = originalFetch; });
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
function checkPocket(geo, bottom, scale = 1) {
  const rings = sliceMesh(geo, bottom + .05).sort((a, b) => Math.abs(area([b])) - Math.abs(area([a])));
  assert.equal(rings.length, 4);
  const [, opening, post, cross] = rings.map(r => bounds([r]));
  assert.ok(Math.abs(opening.w - 16.46) < .01);
  assert.ok(Math.abs(post.w - 5.095 * scale) < .01);
  assert.ok(Math.abs(cross.w - 4.1 * scale) < .01);
  assert.ok(Math.abs(cross.h - 4.1 * scale) < .01);
  assert.ok(Math.abs(Math.abs(area([rings[3]])) - 9.7875 * scale ** 2) < .03);
  assert.ok(Math.hypot(cross.cx - opening.cx, cross.cy - opening.cy) < .01);
  assert.equal(sliceMesh(geo, bottom + 4.17).length, 4);
  assert.equal(sliceMesh(geo, bottom + 4.22).length, 3);
  assert.equal(sliceMesh(geo, bottom + 4.4).length, 1);
  return cross;
}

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
    const cross = checkPocket(lid, lidZ);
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
      if (p.stage !== "lid") continue;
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

function variant(id, options) {
  const d = starterDesign(id);
  Object.assign(d.sculpt, options);
  const saved = migrateDesign(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(saved.sculpt, d.sculpt);
  const m = build(saved);
  assert.deepEqual(m.warnings, []);
  const part = name => m.parts.find(p => p.key === "sculpt-" + name || p.key.startsWith("sculpt-" + name + "-"));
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

test("paw pads clear the fixed claws and toe beans", () => {
  const bear = variant("paw", { animal: "Bear", claws: true, pad: "Heart" });
  const dog = variant("paw", { animal: "Dog", pad: "Round" });
  assert.equal(bear.part("claws").stage, "shell");
  assert.equal(dog.part("claws"), undefined);
  const toeCount = r => r.m.parts
    .filter(p => p.key === "sculpt-toes" || p.key.startsWith("sculpt-toes-"))
    .reduce((sum, p) => sum + p.geo.attributes.position.count, 0);
  assert.ok(toeCount(bear) > toeCount(dog));
});

test("biscuit filling and the frying pan stay on the base", () => {
  const mac = variant("macaron", { filling: 8, sprinkles: 0, face: "None" });
  assert.ok(!mac.part("face") && !mac.part("sugar0"));
  assert.equal(mac.part("filling").stage, "shell");
  const box = mac.part("filling").geo.boundingBox;
  assert.equal(Math.round(box.max.z - box.min.z), 8);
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

test("overhanging cap details and biscuit edges clear the stationary rim at maximum press", () => {
  for (const [id, names] of [["macaron", ["crown", "sugarEdge"]], ["mushroom", ["crown", "gills"]], ["panic", ["grip"]]]) {
    const { m, part } = variant(id, {});
    const high = Math.max(...m.parts.filter(p => p.stage === "shell").map(p => p.geo.boundingBox.max.z));
    for (const name of names) assert.ok(part(name).geo.boundingBox.min.z - m.dims.travel > high, name);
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
