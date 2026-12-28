import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import JSZip from "jszip";
import * as opentype from "opentype.js";
import "tsx";

const { buildModel } = await import("../lib/build.ts");
const { loadModels } = await import("../lib/models.ts");
const { loadIceCream } = await import("../lib/iceCreamModels.ts");
const { textPaths, missingChars } = await import("../lib/fonts.ts");
const { area, bounds, intersect, sliceMesh, subtract } = await import("../lib/geom.ts");
const { export3mf, exportStlZip, filamentColors, printGroups } = await import("../lib/export3mf.ts");
const { parseCherryMx } = await import("../lib/cherryMx.ts");
const { checkFit } = await import("../lib/fitCheck.ts");
const { replaceFilament } = await import("../lib/colors.ts");
const { STARTER_IDS } = await import("../lib/starters.ts");
const { DEFAULT_DESIGN, migrateDesign, starterDesign } = await import("../lib/types.ts");

const { Font, Glyph, Path, parse } = opentype.Font ? opentype : opentype.default;
// A tiny font: "L" is not symmetrical, so mirrored text would be noticed.
function shape(points) {
  const p = new Path();
  points.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
  p.close();
  return p;
}
const font = parse(new Font({
  familyName: "Test", styleName: "Regular", unitsPerEm: 1000, ascender: 800, descender: -200,
  glyphs: [
    new Glyph({ name: ".notdef", advanceWidth: 600, path: shape([[0, 0], [0, 700], [500, 700], [500, 0]]) }),
    new Glyph({ name: "space", unicode: 32, advanceWidth: 300, path: new Path() }),
    new Glyph({ name: "L", unicode: 76, advanceWidth: 600, path: shape([[0, 0], [0, 700], [150, 700], [150, 150], [500, 150], [500, 0]]) }),
  ],
}).toArrayBuffer());

const originalFetch = globalThis.fetch;
globalThis.fetch = async file => new Response(readFileSync("public" + file));
const models = await loadModels();
models.iceCream = await loadIceCream(starterDesign("icecream")).finally(() => { globalThis.fetch = originalFetch; });
const build = design => buildModel({ design, art: null, artGeo: null, fonts: new Map([["Fredoka", font]]), models, lockedOutline: null, tile: null });
const circle = { ...DEFAULT_DESIGN, shape: { ...DEFAULT_DESIGN.shape, id: "circle" } };
const write = (d, under = {}) => ({ ...d, under: { ...d.under, text: "LL", size: 5, ...under } });
const inks = m => m.parts.filter(p => /^under-(ink|mark)/.test(p.key));

function checkClosed(part) {
  const p = part.geo.attributes.position, edges = new Map();
  const vertex = i => [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1000)).join(",");
  for (let i = 0; i < p.count; i += 3) {
    const v = [vertex(i), vertex(i + 1), vertex(i + 2)];
    if (new Set(v).size < 3) continue;
    for (let j = 0; j < 3; j++) {
      const a = v[j], b = v[(j + 1) % 3];
      const back = b + "/" + a, there = a + "/" + b, n = edges.get(back);
      if (!n) edges.set(there, (edges.get(there) ?? 0) + 1);
      else if (n === 1) edges.delete(back);
      else edges.set(back, n - 1);
    }
  }
  assert.equal(edges.size, 0, part.key + " has open edges");
}

test("nothing fills the letters cut into the base of any clicker", () => {
  const dome = { ...circle, mech: { ...circle.mech, kind: "dome" } };
  const mx = d => ({ ...d, fit: { ...d.fit, mxClearance: true } });
  const designs = { stem: circle, "stem mx": mx(circle), dome, "dome mx": mx(dome), ...Object.fromEntries(STARTER_IDS.map(id => [id, starterDesign(id)])) };
  for (const [name, d] of Object.entries(designs)) {
    const m = build(write(d));
    assert.ok(area(m.engraving.open) > 3, name);
    for (const p of m.parts) {
      if (!p.print || p.stage !== "shell") continue;
      assert.ok(area(intersect(m.engraving.open, sliceMesh(p.geo, .3))) < .02, `${name}: ${p.key} fills the letters`);
    }
    checkClosed(m.parts.find(p => p.key === "shell"));
  }
});

test("a deep engraving stays below the socket, which stays closed and rooted in the floor", () => {
  const m = build(write(circle, { depth: 5 }));
  const socket = m.parts.find(p => p.key === "socket");
  socket.geo.computeBoundingBox();
  assert.ok(Math.abs(socket.geo.boundingBox.min.z - (circle.under.floor - .4)) < 1e-5);
  const plain = build(circle).parts.find(p => p.key === "socket");
  plain.geo.computeBoundingBox();
  assert.equal(plain.geo.boundingBox.min.z, 0);
});

test("the message reads from below and stays under an off-centre switch", () => {
  const m = build(write({ ...circle, shape: { ...circle.shape, size: 60 }, mech: { ...circle.mech, auto: false, x: 6, y: -3 } }));
  const b = bounds(m.engraving.open);
  assert.ok(Math.hypot(b.cx - m.mech[0], b.cy - m.mech[1]) < .05);
  assert.ok(m.mech[0] > 1);
  // Each L has its upright on the left when read, so on the right in the model.
  const top = sliceMesh(m.parts.find(p => p.key === "under-shade").geo, .58).map(r => bounds([r])).sort((p, q) => p.cx - q.cx);
  assert.equal(top.length, 2);
  const upright = m.engraving.open[0].filter(p => p.Y / 1000 > b.cy + 1).map(p => p.X / 1000);
  const own = bounds([m.engraving.open[0]]);
  assert.ok(Math.min(...upright) > own.cx);
});

test("coloured letters and highlights fill the cut exactly and never overlap", () => {
  for (const mark of ["none", "outline", "label", "base"]) for (const inlay of [false, true]) {
    const m = build(write(circle, { inlay, mark, color: "#112233", markColor: "#ffcc00", feet: mark === "base" }));
    const parts = inks(m), label = `${mark} ${inlay}`;
    assert.deepEqual(parts.map(p => p.color), [...(inlay ? ["#112233"] : []), ...(mark === "none" ? [] : ["#ffcc00"])], label);
    const slices = [m.parts.find(p => p.key === "shell"), ...parts].map(p => sliceMesh(p.geo, .3));
    slices.forEach((a, i) => slices.slice(i + 1).forEach(b => assert.ok(area(intersect(a, b)) < .05, label)));
    if (!inlay) assert.ok(area(m.engraving.open) > 3, label);
    else assert.equal(m.engraving.open.length, 0, label);
    parts.forEach(p => {
      checkClosed({ ...p, geo: p.geo.index ? p.geo.toNonIndexed() : p.geo });
      p.geo.computeBoundingBox();
      assert.ok(Math.abs(p.geo.boundingBox.min.z) < 1e-6 && Math.abs(p.geo.boundingBox.max.z - .6) < 1e-5);
      if (m.feet.length) assert.ok(area(intersect(sliceMesh(p.geo, .3), m.feet)) < .02);
    });
  }
});

test("a long message shrinks to fit, and one that cannot fit says so", () => {
  const long = build(write(circle, { text: "LLLLLLLLLLLL", size: 8 }));
  assert.match(long.notes.join(), /smaller/);
  assert.equal(long.engraving.open.length, 12);
  const off = build(write(circle, { x: 25 }));
  assert.match(off.warnings.join(), /runs off/);
});

test("hearts and stars are drawn when the font lacks them, and other missing letters are named", () => {
  assert.ok(area(textPaths(font, "Test", "♥", 6)) > 15);
  assert.ok(area(textPaths(font, "Test", "❤️★", 6)) > 20);
  assert.equal(area(textPaths(font, "Test", "é", 6)), 0);
  assert.deepEqual(missingChars(font, "L ♥é"), ["é"]);
  assert.match(build(write(circle, { text: "Lé" })).warnings.join(), /has no “é”/);
});

test("text from the Text panel gets the same colours", () => {
  const text = { id: "a", text: "L", font: "Fredoka", color: "#112233", size: 6, x: 4, y: 0, rot: 0, height: 1, spacing: 0, halo: 1, haloColor: "#ffcc00", surface: "underside", curve: 0 };
  const plain = build({ ...circle, texts: [text] });
  assert.equal(inks(plain).length, 0);
  assert.ok(bounds(plain.engraving.open).cx < -3, "right when read from below is left in the model");
  assert.deepEqual(inks(build({ ...circle, texts: [{ ...text, inlay: true, mark: "label" }] })).map(p => p.color), ["#112233", "#ffcc00"]);
});

test("3MF keeps the colours, and STL cuts the letters in instead", async () => {
  const d = write(circle, { inlay: true, mark: "label", color: "#112233", markColor: "#ffcc00" });
  const m = build(d), colours = filamentColors(printGroups(m.parts));
  assert.ok(colours.includes("#112233") && colours.includes("#ffcc00"));
  const read = async blob => JSZip.loadAsync(await blob.arrayBuffer());
  const config = await (await read(await export3mf(m.parts, 256, 256, "t"))).file("Metadata/model_settings.config").async("string");
  assert.match(config, /Base text/);
  assert.match(config, /Base highlight/);
  assert.doesNotMatch(config, /shadow/);
  const triangles = async parts => new DataView(await (await read(await exportStlZip(parts))).file("shell.stl").async("arraybuffer")).getUint32(80, true);
  assert.equal(await triangles(m.parts), await triangles(m.parts.filter(p => !p.key.startsWith("under-ink"))));
  const next = replaceFilament(d, null, "#ffcc00", "#00ff00").design;
  assert.equal(next.under.markColor, "#00ff00");
  assert.equal(next.under.color, "#112233");
});

test("older projects keep a plain engraving", () => {
  const { under } = migrateDesign({ under: { text: "hi", font: "Fredoka", size: 6, depth: .6, feet: false, floor: 2 } });
  assert.equal(under.inlay, false);
  assert.equal(under.mark, "none");
  assert.equal(under.spacing, .3);
  assert.equal(area(subtract(build(write(circle)).engraving.open, build(circle).outline)), 0);
});

test("a coloured message does not change how the switch fits", () => {
  const mx = parseCherryMx(readFileSync("public/models/cherry_mx_reference_2020.obj", "utf8"));
  const d = { ...circle, fit: { ...circle.fit, mxClearance: true } };
  const before = checkFit(build(d), mx).map(i => i.id ?? i.key ?? i.message);
  assert.deepEqual(checkFit(build(write(d, { inlay: true, mark: "base", depth: 1.6 })), mx).map(i => i.id ?? i.key ?? i.message), before);
});
