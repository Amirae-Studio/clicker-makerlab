import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { JSDOM } from "jsdom";
import JSZip from "jszip";
import "tsx";

const { DOMParser, XMLSerializer } = new JSDOM("").window;
Object.assign(globalThis, { DOMParser, XMLSerializer });
const { makeSvg } = await import("../lib/vectorize.ts");
const { buildModel, artInMm } = await import("../lib/build.ts");
const { loadModels } = await import("../lib/models.ts");
const { parseCherryMx } = await import("../lib/cherryMx.ts");
const { checkFit } = await import("../lib/fitCheck.ts");
const { export3mf, filamentColors, printGroups } = await import("../lib/export3mf.ts");
const { DEFAULT_DESIGN, starterDesign } = await import("../lib/types.ts");
const { readKitItem } = await import("../lib/starterKits.ts");
const F = await import("../lib/filaments.ts");

const originalFetch = globalThis.fetch;
globalThis.fetch = async (file) => new Response(readFileSync("public" + file));
const models = await loadModels().finally(() => { globalThis.fetch = originalFetch; });
const mx = parseCherryMx(readFileSync("public/models/cherry_mx_reference_2020.obj", "utf8"));
const emoji = async (code) => makeSvg(readFileSync(`node_modules/twemoji-svg/dist/${code}.svg`, "utf8"), code, "emoji");
const spool = (id, hex, td) => ({ id, hex, td });
const yellow = spool("yellow", "#f7d32e", 7.6), black = spool("black", "#161616", 0.3), white = spool("white", "#ffffff", 5.1), red = spool("red", "#d03036", 3.3);
const paintOf = (...spools) => ({ shades: true, layer: 0.12, spools });
const build = (design, art, paint) => buildModel({ design, art, artGeo: artInMm(art, design), fonts: new Map(), models, lockedOutline: null, tile: null, paint });
const printed = (m) => m.parts.filter((p) => p.print);
const box = (p) => { p.geo.computeBoundingBox(); return p.geo.boundingBox; };
const volume = (g) => {
  const a = g.index ? g.toNonIndexed().attributes.position : g.attributes.position;
  let v = 0;
  for (let i = 0; i < a.count; i += 3) {
    const [x, y, z, p, q, r, s, t, u] = [0, 1, 2].flatMap((k) => [a.getX(i + k), a.getY(i + k), a.getZ(i + k)]);
    v += (x * (q * u - r * t) - y * (p * u - r * s) + z * (p * t - q * s)) / 6;
  }
  return v;
};

test("black under yellow darkens it and white lightens it, less so as the yellow gets thicker", () => {
  const L = (hex) => F.oklab(hex)[0];
  const shade = (under, t) => F.layOver(yellow.hex, under.hex, F.coverage(t, yellow.td));
  assert.ok(L(shade(black, 0.12)) < L(shade(black, 0.24)) && L(shade(black, 0.24)) < L(yellow.hex));
  assert.ok(L(shade(white, 0.12)) > L(shade(white, 0.24)) && L(shade(white, 0.24)) > L(yellow.hex));
  assert.equal(shade(black, 0.76), yellow.hex, "opaque at a tenth of its transmission distance");
  assert.equal(F.guessTd("#101010"), 0.3);
});

test("mixes reach a colour none of the filaments has", () => {
  const paint = paintOf(yellow, black, white);
  const want = "#a5903a", options = F.stackOptions(paint, 0.8, "#ffffff", [0.12, 0.24, 0.36, 0.48]);
  const [mixed] = F.match([{ want, options }]), [plain] = F.match([{ want, options: F.plainOptions(paint) }]);
  assert.deepEqual([mixed.top, mixed.under], ["yellow", "black"]);
  assert.ok(F.colourGap(want, mixed.look) < F.colourGap(want, plain.look) / 2);
});

test("different colours stay apart when a close second is available", () => {
  const options = F.plainOptions(paintOf(yellow, red, black));
  assert.deepEqual(F.match([{ want: yellow.hex, options }, { want: "#ee8a2a", options }]).map((o) => o.top), ["yellow", "red"]);
  assert.deepEqual(F.match([{ want: "#ee8a2a", options }]).map((o) => o.top), ["yellow"], "on its own the closest one wins");
});

test("layer lines are counted from the bed in both print directions", () => {
  const up = new F.LayerGrid(0.12, 5, 1);
  assert.equal(up.snap(5.3), 5.32);
  assert.deepEqual(up.depths(5.44, 1), [0.12, 0.24]);
  const down = new F.LayerGrid(0.12, 10, -1);
  assert.deepEqual(down.depths(10, 0.5), [0.2, 0.32, 0.44], "face down, the visible layer is the thicker first one");
  assert.deepEqual(down.depths(9.8, 0.3), [0.12, 0.24]);
});

const sources = { smile: await emoji("1f600"), lion: await emoji("1f981"), clover: await emoji("1f340") };
const variants = { "face down": {}, "picture cap": { fit: { guide: false } }, flush: { relief: { style: "inlay" } }, "no border": { shape: { border: 0 } }, puffy: { relief: { style: "pop" }, fit: { guide: false } } };
const designOf = (v) => { const d = structuredClone(DEFAULT_DESIGN); for (const k in v) Object.assign(d[k], v[k]); d.fit.mxClearance = true; return d; };

for (const [name, v] of Object.entries(variants)) test(`${name}: only my filaments are used, on layer lines, and it still fits the switch`, () => {
  for (const [pic, art] of Object.entries(sources)) for (const layer of F.LAYERS) {
    const paint = { ...paintOf(yellow, black, white, red), layer }, own = new Set(paint.spools.map((s) => s.hex));
    const m = build(designOf(v), art, paint), at = `${pic} ${layer}`;
    for (const c of filamentColors(printGroups(m.parts))) assert.ok(own.has(c), `${at}: ${c}`);
    assert.deepEqual(checkFit(m, mx), [], at);
    if (layer === 0.12) assert.ok(m.recipes.some((r) => r.under), `${at} uses a mix`);
    const [group] = printGroups(m.parts).filter((g) => g.name === "Button top");
    const lo = Math.min(...group.parts.map((p) => box(p).min.z)), hi = Math.max(...group.parts.map((p) => box(p).max.z));
    for (const p of group.parts.filter((x) => x.key.endsWith("-under"))) {
      // the change of filament sits on a layer line of the print
      const z = box(p).max.z, u = group.flip ? hi - z : z - lo, k = (u - 0.2) / layer;
      const slack = v.relief?.style === "inlay" ? 0.021 : 0.002; // flush colours stand 0.02 mm proud
      assert.ok(Math.abs(k - Math.round(k)) * layer < slack, `${at} ${p.key}: ${u}`);
      if (p.key === "lid-under") continue;
      const upper = m.parts.find((x) => x.key === p.key.slice(0, -6));
      assert.ok(Math.abs(box(upper).min.z - z) < 1e-4, `${at} ${p.key} touches its upper layer`);
    }
  }
});

test("the slab under the button top fills its hollow exactly", () => {
  const d = designOf({ fit: { guide: false } }), art = { ...sources.clover, recolor: { 0: "#8a7a30", 1: "#8a7a30" } };
  const m = build(d, art, paintOf(yellow, black)), flat = build(d, art, { ...paintOf(yellow, black), shades: false });
  const of = (x, key) => x.parts.find((p) => p.key === key);
  const slab = of(m, "lid-under");
  assert.ok(slab, "the top itself is mixed");
  const grew = m.dims.lidT - flat.dims.lidT, face = volume(flat.parts.find((p) => p.key === "lid").geo);
  assert.ok(volume(slab.geo) > 20);
  assert.ok(volume(of(m, "lid").geo) + volume(slab.geo) - face < grew * 2500 + 1, "nothing is printed twice");
  assert.ok(volume(of(m, "lid").geo) + volume(slab.geo) >= face - 0.5, "and nothing is missing");
  assert.equal(of(m, "lid-look").print, false);
});

test("every coloured mesh in the 3MF is closed, and the project carries its layer height", async () => {
  for (const v of [{}, { fit: { guide: false } }]) {
    const m = build(designOf(v), sources.lion, paintOf(yellow, black, white, red));
    const zip = await JSZip.loadAsync(await (await export3mf(m.parts, 256, 256, "Test", false, 0.12)).arrayBuffer());
    const config = JSON.parse(await zip.file("Metadata/project_settings.config").async("string"));
    assert.equal(config.layer_height, "0.12");
    assert.equal(config.initial_layer_print_height, "0.2");
    const xml = (await Promise.all(Object.keys(zip.files).filter((f) => /objects\/.*\.model$/i.test(f)).map((f) => zip.file(f).async("string")))).join("");
    const names = printed(m).filter((p) => /-under$/.test(p.key));
    assert.ok(names.length);
    const open = [...xml.matchAll(/<mesh>.*?<\/mesh>/gs)].map(([mesh]) => {
      const edges = new Map();
      for (const [, a, b, c] of mesh.matchAll(/v1="(\d+)" v2="(\d+)" v3="(\d+)"/g))
        for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = +p < +q ? `${p}/${q}` : `${q}/${p}`; edges.set(k, (edges.get(k) ?? 0) + (+p < +q ? 1 : -1)); }
      return [...edges.values()].filter(Boolean).length;
    });
    const before = build(designOf(v), sources.lion);
    assert.ok(before.parts.length < m.parts.length);
    // the button top's guide and plug may leave a few open edges of their own; the colours may not
    const plainZip = await JSZip.loadAsync(await (await export3mf(before.parts, 256, 256, "Test")).arrayBuffer());
    assert.equal(JSON.parse(await plainZip.file("Metadata/project_settings.config").async("string")).layer_height, undefined);
    assert.ok(open.filter(Boolean).length <= 2, `open meshes: ${open}`);
  }
});

test("without shades each part takes the closest filament and the geometry does not change", () => {
  for (const d of [designOf({}), designOf({ fit: { guide: false } })]) {
    const plain = build(d, sources.lion), mine = build(d, sources.lion, { ...paintOf(yellow, black, white), shades: false });
    assert.deepEqual(mine.parts.map((p) => p.key), plain.parts.map((p) => p.key));
    mine.parts.forEach((p, i) => assert.ok(Math.abs(volume(p.geo) - volume(plain.parts[i].geo)) < 1e-6));
    assert.deepEqual(plain.recipes, []);
    assert.ok(mine.recipes.length && mine.recipes.every((r) => !r.under));
  }
  const ghost = build(starterDesign("ghost"), null, paintOf(black, white));
  for (const c of filamentColors(printGroups(ghost.parts))) assert.ok([black.hex, white.hex].includes(c));
  assert.equal(filamentColors(printGroups(ghost.parts)).length, 2, "the face stays readable");
});

test("saved clickers build with a small set of spools", () => {
  for (const file of ["fox-ef79afaa", "blue-bird-cc508a73", "strawberry-8cfd505f"]) {
    const kit = readKitItem(JSON.parse(readFileSync(`starter-kits/${file}.json`, "utf8")), file);
    const m = build(kit.design, kit.art, paintOf(yellow, black, white, red));
    const plain = build(kit.design, kit.art);
    assert.ok(filamentColors(printGroups(m.parts)).length <= 4, file);
    assert.deepEqual(checkFit(m, mx).map((i) => i.code), checkFit(plain, mx).map((i) => i.code), file);
    assert.ok(m.recipes.every((r) => r.parts.length && /^#[0-9a-f]{6}$/.test(r.look)));
  }
});

test("saved filaments survive a reload and bad data does not", () => {
  const prefs = { on: true, shades: false, layer: 0.08, spools: [{ id: "a", name: "Sunny", hex: "#f7d32e", td: 7.6, on: true }, { id: "b", name: "Ink", hex: "#000000", td: 0.3, on: false }] };
  assert.deepEqual(F.parsePrefs(JSON.stringify(prefs)), prefs);
  assert.deepEqual(F.toPaint(prefs).spools.map((s) => s.id), ["a"]);
  assert.equal(F.toPaint({ ...prefs, on: false }), null);
  assert.equal(F.toPaint({ ...prefs, spools: [] }), null);
  for (const bad of [null, "", "{", "null", "[]", '{"spools":5}']) assert.deepEqual(F.parsePrefs(bad).spools, []);
  assert.deepEqual(F.parsePrefs('{"spools":[{"id":"x","hex":"red"},{"id":"y","hex":"#FFFFFF","td":"abc"}],"layer":3}').spools, [{ id: "y", name: "", hex: "#ffffff", td: 4, on: true }]);
  assert.ok(F.shadeCard(paintOf(yellow, black, white, red)).length > 10);
});

test("colours given to single parts are printed with the user's filaments too", async () => {
  const art = await emoji("1f981"), paint = paintOf(yellow, black, white, red);
  const own = new Set(paint.spools.map((s) => s.hex));
  const design = { ...structuredClone(DEFAULT_DESIGN), partColors: { shell: "#c62a30", lid: "#7d6a22" } };
  const plain = build(design, art), m = build(design, art, paint);
  const part = (model, key) => model.parts.find((p) => p.key === key);
  assert.deepEqual([part(plain, "shell").color, part(plain, "lid").color], ["#c62a30", "#7d6a22"]);
  assert.ok(printed(m).every((p) => own.has(p.color.toLowerCase())));
  assert.equal(part(m, "shell").color, red.hex);
  assert.equal(m.recipes.find((r) => r.parts.includes("Button top")).want, "#7d6a22");
  const starter = { ...starterDesign("macaron"), partColors: { shell: "#c62a30" } };
  assert.equal(part(buildModel({ design: starter, art: null, artGeo: null, fonts: new Map(), models, lockedOutline: null, tile: null, paint }), "shell").color, red.hex);
});
