import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry } from "three";
import JSZip from "jszip";
import "tsx";

const { pickerPalette, replaceFilament, colorOf } = await import("../lib/colors.ts");
const { DEFAULT_DESIGN, starterDesign, SWATCHES } = await import("../lib/types.ts");
const { printGroups, filamentColors, export3mf } = await import("../lib/export3mf.ts");

test("picker filament numbers match printable parts and the exported 3MF", async () => {
  const part = (key, stage, color, print = true) => ({ key, name: key, stage, color, print, geo: new BoxGeometry() });
  const parts = [
    part("lid", "lid", "#FDFCF8"),
    part("sw-pins", "switch", "#ffff00", false),
    part("shell", "shell", "#aAbBcC"),
    part("art-0-p1", "lid", "#345678"),
    part("charm", "shell", "#aabbcc"),
    part("cap", "cap", "#123456"),
  ];
  const filaments = filamentColors(printGroups(parts));
  assert.deepEqual(filaments, ["#aabbcc", "#345678", "#fdfcf8", "#123456"]);
  const file = await export3mf(parts, 256, 256, "Test");
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const config = JSON.parse(await zip.file("Metadata/project_settings.config").async("string"));
  assert.deepEqual(config.filament_colour.map(c => c.toLowerCase()), filaments);
});

test("extra swatches keep artwork colours and presets without duplicating used filaments", () => {
  const art = {
    layers: [{ idx: 0 }, { idx: 1 }, { idx: 2 }, { idx: 1 }],
    palette: [{ r: 12, g: 34, b: 56 }],
    recolor: { 1: "#ABCDEF", 2: "#FDFCF8" },
  };
  const { filaments, more } = pickerPalette(["#abcdef", "#fdfcf8"], art);
  assert.deepEqual(more, ["#0c2238", ...SWATCHES.filter(c => c !== "#fdfcf8")]);
  assert.equal(new Set([...filaments, ...more]).size, filaments.length + more.length);
  assert.deepEqual(pickerPalette([], null), { filaments: [], more: SWATCHES });
});

test("one spool replacement updates matching print settings, lettering and artwork without mutating undo data", () => {
  const design = structuredClone(DEFAULT_DESIGN);
  Object.assign(design.colors, {
    shell: "#AABBCC", lid: "#aabbcc", charm: "#aabbcc", band: "#aabbcc", cap: "#aabbcc",
    plate: "#aabbcc", stem: "#aabbcc",
  });
  design.texts = [{ color: "#aabbcc", haloColor: "#AAbbcc" }, { color: "#123456", haloColor: "#000000" }];
  const art = {
    palette: [{ r: 170, g: 187, b: 204 }, { r: 1, g: 2, b: 3 }, { r: 170, g: 187, b: 204 }],
    recolor: { 1: "#AaBbCc", 2: "#998877" }, mapping: [0, 1, 2],
    pieces: [{ idx: 0, lift: 2 }, { idx: 1, color: "#000000" }, { idx: 2, color: "#aabbcc", lift: 1 }],
  };
  const original = structuredClone({ design, art });
  const result = replaceFilament(design, art, "#aabbcc", "#010203");
  for (const part of ["shell", "lid", "charm", "band", "cap"]) assert.equal(result.design.colors[part], "#010203");
  assert.equal(result.design.colors.plate, "#aabbcc");
  assert.equal(result.design.colors.stem, "#aabbcc");
  assert.deepEqual(result.design.texts, [{ color: "#010203", haloColor: "#010203" }, design.texts[1]]);
  assert.deepEqual(result.art.recolor, { 0: "#010203", 2: "#998877" });
  assert.equal(colorOf(result.art, 1), "#010203");
  assert.deepEqual(result.art.pieces, [art.pieces[0], art.pieces[1], { idx: 2, color: "#010203", lift: 1 }]);
  assert.deepEqual(result.art.mapping, art.mapping);
  assert.deepEqual({ design, art }, original);
});

test("sculpted clickers can merge two spools and recolour them together", () => {
  const design = starterDesign("bunny");
  const merged = replaceFilament(design, null, design.colors.shell, design.colors.lid);
  const result = replaceFilament(merged.design, null, design.colors.lid, "#bbee00");
  assert.equal(result.art, null);
  for (const key of ["shell", "lid", "charm"]) assert.equal(result.design.colors[key], "#bbee00");
  assert.equal(result.design.colors.accent, design.colors.accent);
  assert.equal(replaceFilament(design, null, "#FDFCF8", "#fdfcf8").design, design);
});
