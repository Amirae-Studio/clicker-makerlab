import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { JSDOM } from "jsdom";
import "tsx";

const { DOMParser, XMLSerializer } = new JSDOM("").window;
Object.assign(globalThis, { DOMParser, XMLSerializer });
const { makeSvg } = await import("../lib/vectorize.ts");
const { buildModel, artInMm } = await import("../lib/build.ts");
const { loadModels } = await import("../lib/models.ts");
const { loadIceCream } = await import("../lib/iceCreamModels.ts");
const { parseCherryMx, MX_STROKE } = await import("../lib/cherryMx.ts");
const { checkFit, optimizeFit } = await import("../lib/fitCheck.ts");
const { DEFAULT_DESIGN, migrateDesign, starterDesign } = await import("../lib/types.ts");
const { STARTER_IDS } = await import("../lib/starters.ts");

const originalFetch = globalThis.fetch;
globalThis.fetch = async file => new Response(readFileSync("public" + file));
const models = await loadModels();
models.iceCream = await loadIceCream(starterDesign("icecream")).finally(() => { globalThis.fetch = originalFetch; });
const mx = parseCherryMx(readFileSync("public/models/cherry_mx_reference_2020.obj", "utf8"));
const svg = readFileSync("node_modules/twemoji-svg/dist/1f340.svg", "utf8");
const clover = { ...await makeSvg(svg, "clover", "emoji"), twemoji: "1F340" };
const build = (design, art = null) => buildModel({
  design, art, artGeo: artInMm(art, design), fonts: new Map(), models, lockedOutline: null, tile: null,
});
const buildClover = d => build(d, clover);

function verifyRepair(design, rebuild) {
  const original = structuredClone(design);
  const m = rebuild(design);
  const result = optimizeFit(design, m, mx, rebuild);
  assert.deepEqual(design, original);
  assert.deepEqual(result.issues, []);
  assert.ok(result.repair.changes.length);
  const saved = migrateDesign(JSON.parse(JSON.stringify(result.repair.design)));
  const repaired = rebuild(saved);
  assert.deepEqual(checkFit(repaired, mx), []);
  return { m, saved, repaired };
}

for (const [border, expected] of [[1.2, 1.30], [0, .56]]) {
  test(`clover with ${border} mm border blocks export during the stroke and keeps its outline after repair`, () => {
    const d = structuredClone(DEFAULT_DESIGN);
    d.shape.border = border;
    const { m, saved, repaired } = verifyRepair(d, buildClover);
    assert.deepEqual(m.warnings, []);
    const issues = checkFit(m, mx);
    assert.ok(Math.abs(issues.find(i => i.code === "top").at - expected) < .05);
    assert.ok(issues.some(i => i.code === "socket"));
    assert.ok(issues.some(i => i.code === "floor"));
    assert.equal(saved.fit.mxClearance, true);
    assert.deepEqual(repaired.lidOutline, m.lidOutline);
    assert.deepEqual(repaired.outline, m.outline);
    assert.ok(repaired.dims.plateZ - saved.under.floor > 7.84);
  });
}

test("all sculpted starter pockets clear the MX switch after optimization", () => {
  for (const id of STARTER_IDS) {
    const d = starterDesign(id);
    if (d.fit.mxClearance) assert.deepEqual(checkFit(build(d), mx), [], id);
    d.fit.mxClearance = false;
    // A cone raises its switch on a solid foot, so its socket always has the clearance.
    if (id === "icecream") {
      assert.deepEqual(checkFit(build(d), mx), [], id);
      continue;
    }
    const { m, repaired } = verifyRepair(d, build);
    assert.deepEqual(repaired.lidOutline, m.lidOutline, id);
  }
});

// Test the assembled designs after a project round trip, including the
// smallest ghost hem and largest lily pad and tub allowed by the editor.
for (const [id, size, edits, moving, fixed, absent] of [
  ["capybara", 38, { topper: "Mini capybara" }, "mini-nose", "muzzle", "leaf"],
  ["capybara", 28, { topper: "Mushroom" }, "spots", "ears", "mini"],
  ["turtle", 44, { fruit: "Kiwi", pattern: false }, "core", "scales", "seeds"],
  ["turtle", 44, { fruit: "Orange" }, "segments", "flippers", "seeds"],
  ["frog", 90, { face: "Sleepy", tongue: true, crown: false }, "tongue", "lotus", "diadem"],
  ["duck", 90, { hat: "Sailor", water: 1, bubbles: 0, bill: "Quack" }, "hat", "rim", "bubbles"],
  ["axolotl", 45, { gills: "Frilly", freckles: false, label: "BUBBLE" }, "face", "label", "spots"],
  ["ghost", 28, { hat: "Pumpkin", pumpkin: false, glow: true }, "hat-stem", "stars", "pumpkin"],
]) {
  test(id + " keeps " + moving + " on the button and " + fixed + " on the shell through a press", () => {
    const d = starterDesign(id);
    d.shape.size = size;
    Object.assign(d.sculpt, edits);
    const saved = migrateDesign(JSON.parse(JSON.stringify(d)));
    assert.deepEqual(saved.sculpt, d.sculpt);
    const model = build(saved);
    const stage = key => model.parts.find(p => p.key === "sculpt-" + key)?.stage;
    assert.equal(stage(moving), "lid");
    assert.equal(stage(fixed), "shell");
    assert.equal(stage(absent), undefined);
    assert.deepEqual(checkFit(model, mx), []);
  });
}

test("the dome cap can stay separate and move with the lid", () => {
  const d = structuredClone(DEFAULT_DESIGN);
  d.mech.kind = "dome";
  d.fit.fuse = false;
  const { repaired } = verifyRepair(d, build);
  assert.ok(repaired.parts.some(p => p.stage === "cap" && p.print));
  assert.deepEqual(optimizeFit(d, repaired, mx, () => assert.fail("already valid")), { issues: [] });
});

test("a changed design is checked again even with MX clearance enabled", () => {
  const d = structuredClone(DEFAULT_DESIGN);
  Object.assign(d.fit, { mxClearance: true, travel: 3.6, seat: 2 });
  const { m, saved } = verifyRepair(d, buildClover);
  assert.ok(checkFit(m, mx).some(i => i.code === "travel"));
  assert.ok(checkFit(m, mx).some(i => i.code === "engagement"));
  assert.equal(saved.fit.seat, .4);
  assert.equal(saved.fit.travel, 4.6);
  d.fit.seat = -.5;
  assert.ok(checkFit(buildClover(d), mx).some(i => i.code === "cross"));
});

test("a small clover can grow to accommodate the switch", () => {
  const d = structuredClone(DEFAULT_DESIGN);
  d.shape.size = 28;
  d.fit.autoGrow = false;
  const { m, repaired } = verifyRepair(d, buildClover);
  assert.ok(m.warnings.length);
  assert.ok(repaired.grown > 1);
});

test("unresolved and missing meshes fail closed", () => {
  const d = structuredClone(DEFAULT_DESIGN);
  const m = buildClover(d);
  const result = optimizeFit(d, m, mx, () => m);
  assert.ok(result.issues.length);
  assert.equal(result.repair, undefined);
  assert.equal(d.fit.mxClearance, false);
  assert.throws(() => checkFit({ ...m, parts: m.parts.filter(p => p.key !== "socket") }, mx), /missing/);
});

test("a fixed obstruction in a repaired design still blocks the moving top", async () => {
  const d = structuredClone(DEFAULT_DESIGN);
  d.fit.mxClearance = true;
  const m = buildClover(d);
  assert.deepEqual(checkFit(m, mx), []);
  // A new tab projecting into the lid path must be tested even though all
  // fit settings are unchanged and there are no construction warnings.
  const { BoxGeometry } = await import("three");
  const part = m.parts.find(p => p.key === "lid");
  const geo = new BoxGeometry(20, 20, 1).translate(...m.mech, m.dims.lidZ - 1);
  m.parts.push({ ...part, key: "fixed-tab", stage: "shell", geo });
  assert.ok(checkFit(m, mx).some(i => i.code === "rim"));
});

test("repaired clover guide and socket have closed edges after 3MF welding", async () => {
  const { export3mf, exportStlZip } = await import("../lib/export3mf.ts");
  const { default: JSZip } = await import("jszip");
  const { repaired } = verifyRepair(structuredClone(DEFAULT_DESIGN), buildClover);
  const read = async blob => JSZip.loadAsync(await blob.arrayBuffer(), { checkCRC32: true });
  const project = await read(await export3mf(repaired.parts, 256, 256, "Clover", true));
  const settings = await project.file("Metadata/model_settings.config").async("string");
  for (const [num, name] of [[1, "Switch socket (MX clearance)"], [2, "Button top"]]) {
    const xml = await project.file(`3D/Objects/object_${num}.model`).async("string");
    const id = [...settings.matchAll(/<part id="(\d+)"[^>]*><metadata key="name" value="([^"]+)"/g)].find(m => m[2] === name)[1];
    const mesh = xml.split(`<object id="${id}"`)[1].split("</mesh>")[0];
    const edges = new Map();
    for (const [, a, b, c] of mesh.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)) {
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        assert.ok(!edges.has(u + "," + v), name + " duplicate edge");
        edges.set(u + "," + v, v + "," + u);
      }
    }
    assert.ok(edges.size > 0);
    for (const reverse of edges.values()) assert.ok(edges.has(reverse), name + " open edge");
  }
  const stls = await read(await exportStlZip(repaired.parts, true));
  for (const file of ["shell.stl", "button-top.stl"]) {
    const data = new DataView(await stls.file(file).async("arraybuffer"));
    assert.equal(data.byteLength, 84 + data.getUint32(80, true) * 50);
  }
});

test("a filled clover stays filled during optimization and limits its long guide", () => {
  const d = structuredClone(DEFAULT_DESIGN);
  d.shell.fill = true;
  d.charm.on = true;
  d.fit.guideDepth = 8;
  const { saved, repaired } = verifyRepair(d, buildClover);
  assert.ok(saved.shell.fill && saved.charm.on);
  const { floorZ, guideH, lidZ, travel } = repaired.dims;
  assert.ok(guideH > 0 && guideH < d.fit.guideDepth + travel);
  assert.ok(lidZ - guideH - travel > floorZ + .4);
  assert.equal(saved.fit.guideDepth, 8);
});

test("the filled base and loop clear the MX switch on every sculpted starter and the dome", () => {
  for (const id of [...STARTER_IDS, "dome"]) {
    const d = id === "dome" ? structuredClone(DEFAULT_DESIGN) : starterDesign(id);
    if (id === "dome") d.mech.kind = "dome";
    d.shell.fill = d.charm.on = d.fit.mxClearance = true;
    const m = build(d);
    assert.deepEqual(checkFit(m, mx), [], id);
    const socket = m.parts.find(p => p.key === "socket");
    assert.ok(Math.abs(m.dims.floorZ - socket.geo.boundingBox.max.z) < .03, id);
    assert.ok(m.parts.some(p => p.key === "charm" && p.print), id);
  }
});

test("a full-width picture cap prints upright with a removable disc and a recessed MX cross", async () => {
  const { area, bounds, sliceMesh } = await import("../lib/geom.ts");
  const { export3mf, exportStlZip, printGroups } = await import("../lib/export3mf.ts");
  const { STLLoader } = await import("three/examples/jsm/loaders/STLLoader.js");
  const { default: JSZip } = await import("jszip");
  const d = structuredClone(DEFAULT_DESIGN);
  Object.assign(d.fit, { guide: false, mxClearance: true });
  d.shell.fill = true;
  const m = buildClover(d);
  assert.equal(m.dims.lidT, 6.83);
  assert.ok(Math.abs(m.dims.shellH - m.dims.lidZ - 2.83) < .001);
  assert.deepEqual(checkFit(m, mx), []);
  const [, button] = printGroups(m.parts);
  assert.equal(button.flip, false);
  const pad = button.parts.find(p => p.stage === "support");
  assert.ok(pad.print);
  // If the disc was left on the cap, the switch could not be fitted.
  assert.ok(checkFit({ ...m, parts: m.parts.map(p => p === pad ? { ...p, stage: "lid" } : p) }, mx)
    .some(issue => issue.code === "cross"));

  const zip = async blob => JSZip.loadAsync(await (await blob).arrayBuffer(), { checkCRC32: true });
  const project = await zip(export3mf(m.parts, 256, 256, "Edge"));
  const settings = await project.file("Metadata/model_settings.config").async("string");
  assert.match(settings, /Remove before assembly/);
  const objects = await project.file("3D/Objects/object_2.model").async("string");
  const padId = settings.match(/<part id="(\d+)"[^>]*><metadata key="name" value="Remove before assembly"/)[1];
  const support = objects.split('<object id="' + padId + '"')[1].split("</mesh>")[0];
  assert.deepEqual(new Set([...support.matchAll(/<vertex [^>]* z="([^"]+)"/g)].map(m => Number(m[1]))), new Set([0, .89]));

  const stls = await zip(exportStlZip(m.parts));
  const cap = new STLLoader().parse(await stls.file("button-top.stl").async("arraybuffer"));
  const section = z => sliceMesh(cap, z).sort((a,b) => Math.abs(area([b])) - Math.abs(area([a])));
  // Check the actual exported rim, not just the intended outline.
  const shell = new STLLoader().parse(await stls.file("shell.stl").async("arraybuffer"));
  shell.computeBoundingBox();
  const rim = shell.boundingBox.max.z;
  assert.ok(Math.abs(m.dims.lidZ + m.dims.lidT - MX_STROKE - rim) < .001);
  const first = section(.4);
  for (const press of [0, 2, MX_STROKE]) {
    const walls = sliceMesh(shell, m.dims.lidZ - press + .4);
    const bore = walls.find(ring => area([ring]) < 0);
    assert.ok(bore, "cap must already be inside the shell at " + press + " mm");
    for (const axis of ["w", "h"]) {
      const gap = (bounds([bore])[axis] - bounds([first[0]])[axis]) / 2;
      assert.ok(Math.abs(gap - d.fit.skirtGap) < .02);
    }
  }
  assert.equal(first.length, 3);
  assert.ok(Math.abs(area([first[1]]) + 14.8 ** 2) < .05);
  assert.ok(Math.abs(bounds([first[2]]).w - 9.88) < .01);
  assert.equal(section(.96).length, 2); // release gap
  const shaft = section(1.05);
  assert.equal(shaft.length, 4);
  assert.ok(Math.abs(Math.abs(area([shaft[3]])) - 9.7875) < .03);
  assert.ok(Math.abs(area([section(4.77)[1]])) < 135);
  assert.equal(section(4.79).length, 1);
});

test("the shell follows narrow picture details through the stroke with adjustable clearance", async () => {
  const { area, bounds, offset, subtract } = await import("../lib/geom.ts");
  const svg = readFileSync("node_modules/twemoji-svg/dist/1f3b5.svg", "utf8");
  const note = { ...await makeSvg(svg, "note", "emoji"), twemoji: "1F3B5" };
  const d = structuredClone(DEFAULT_DESIGN);
  Object.assign(d.fit, { guide: false, mxClearance: true });
  d.shape.border = 0;
  d.charm.on = true;
  for (const gap of [.2, .5, 1.2]) {
    d.fit.skirtGap = gap;
    const m = build(d, note);
    const { shellH, lidZ, lidT } = m.dims;
    assert.ok(shellH > lidZ);
    assert.ok(Math.abs(lidZ + lidT - MX_STROKE - shellH) < .001);
    assert.ok(area(subtract(offset(m.lidOutline, gap - .02), m.cavity)) < .01);
    for (const axis of ["w", "h"]) {
      const margin = (bounds(m.outline)[axis] - bounds(m.lidOutline)[axis]) / 2;
      assert.ok(Math.abs(margin - (gap + d.shell.wall)) < .02);
    }
    assert.deepEqual(checkFit(m, mx), []);
  }
});

test("resizing a rotated edge picture keeps the pocket aligned and the standard lid independent", async () => {
  const { printGroups } = await import("../lib/export3mf.ts");
  const svg = readFileSync("node_modules/twemoji-svg/dist/1f420.svg", "utf8");
  const fish = { ...await makeSvg(svg, "fish", "emoji"), twemoji: "1F420" };
  const d = structuredClone(DEFAULT_DESIGN);
  d.fit.guide = false;
  d.fit.mxClearance = true;
  d.shape.border = 0;
  Object.assign(d.relief, { edgeLid: 7.8, stemPad: false, style: "inlay" });
  d.shell.extra = 2;
  const m = build(migrateDesign(JSON.parse(JSON.stringify(d))), fish);
  assert.notEqual(m.mechAngle, 0);
  assert.equal(m.dims.lidT, 9.8);
  assert.ok(Math.abs(m.dims.shellH - m.dims.lidZ - (9.8 - MX_STROKE)) < .001);
  assert.ok(!m.parts.some(p => p.stage === "support" || p.key === "riser"));
  assert.equal(printGroups(m.parts)[1].flip, false);
  assert.deepEqual(checkFit(m, mx), []);
  d.fit.guide = true;
  const guided = build(d, fish);
  assert.equal(guided.dims.lidT, DEFAULT_DESIGN.relief.lid);
  assert.equal(printGroups(guided.parts)[1].flip, true);
});

test("drink garnishes clear the switch and mug at small and large sizes", () => {
  for (const id of ["latte", "cocoa"]) for (const size of [28, 90]) {
    const d = starterDesign(id);
    d.shape.size = size;
    d.charm.on = true;
    Object.assign(d.sculpt, {
      cup: size === 28 ? "Teacup" : "Round", saucer: true, rim: true,
      latteArt: "Panda", cocoaTopper: "Choc & wafer", mallows: 14,
    });
    const m = build(d);
    assert.deepEqual(m.warnings, []);
    assert.deepEqual(checkFit(m, mx), []);
  }
});

test("raised daisies stay outside the moving drink even on a thin shell", () => {
  for (const cup of ["Classic", "Teacup", "Petal", "Orb"]) {
    const d = starterDesign("latte");
    Object.assign(d.sculpt, { cup, mugPattern: "Daisies" });
    d.shell.wall = 1.2;
    d.fit.skirtGap = .2;
    assert.deepEqual(checkFit(build(d), mx), [], cup);
  }
});
