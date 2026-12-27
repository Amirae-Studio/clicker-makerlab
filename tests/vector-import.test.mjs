import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { JSDOM } from "jsdom";
import "tsx";

const { DOMParser, XMLSerializer } = new JSDOM("").window;
Object.assign(globalThis, { DOMParser, XMLSerializer });
const { readSvg } = await import("../lib/svg.ts");
const { makeSvg, retrace } = await import("../lib/vectorize.ts");
const { visibleLayers, rgbHex } = await import("../lib/colors.ts");
const { artInMm, buildModel } = await import("../lib/build.ts");
const { DEFAULT_DESIGN } = await import("../lib/types.ts");
const { readKitItem } = await import("../lib/starterKits.ts");
const { area, intersect, offset, subtract, union } = await import("../lib/geom.ts");

test("the original kiss emoji produces distinct 3D heart and shadow parts", async () => {
  const text = readFileSync("node_modules/twemoji-svg/dist/1f618.svg", "utf8");
  const art = { ...await makeSvg(text, "kiss", "emoji"), twemoji: "1F618" };
  assert.equal(art.engine, "svg");
  assert.deepEqual(art.palette.map(rgbHex), ["#ffcc4d", "#664500", "#dd2e44", "#ffac33"]);
  const design = structuredClone(DEFAULT_DESIGN);
  design.relief.style = "pop";
  const artGeo = artInMm(JSON.parse(JSON.stringify(art)), design);
  const [, , red, orange] = artGeo.regions;
  assert.ok(area(red.paths) > 4 * area(orange.paths));
  assert.ok(area(intersect(red.paths, orange.paths)) < 0.005);
  const model = buildModel({ design, art, artGeo, fonts: new Map(), models: null, lockedOutline: null, tile: null });
  // the yellow face is the button top itself; with a border round it, the face still stands up from it
  assert.equal(model.parts.find(p => p.key === "lid").color, "#ffcc4d");
  const parts = model.parts.filter(p => p.key.startsWith("art-"));
  assert.deepEqual(parts.map(p => p.color), art.palette.map(rgbHex));
  for (const p of parts) assert.ok(p.geo.attributes.position.array.every(Number.isFinite));
  // with no border the face covers the whole top, so only the other colours are raised on it
  const edge = structuredClone(design);
  edge.shape.border = 0;
  const flush = buildModel({ design: edge, art, artGeo: artInMm(JSON.parse(JSON.stringify(art)), edge), fonts: new Map(), models: null, lockedOutline: null, tile: null });
  assert.equal(flush.parts.find(p => p.key === "lid").color, "#ffcc4d");
  assert.deepEqual(flush.parts.filter(p => p.key.startsWith("art-")).map(p => p.color), art.palette.map(rgbHex).slice(1));
  // turned off, the face is a raised layer on a plain top again
  design.relief.base = false;
  const plain = buildModel({ design, art, artGeo, fonts: new Map(), models: null, lockedOutline: null, tile: null });
  assert.equal(plain.parts.find(p => p.key === "lid").color, DEFAULT_DESIGN.colors.lid);
  assert.deepEqual(plain.parts.filter(p => p.key.startsWith("art-")).map(p => p.color), art.palette.map(rgbHex));
});

test("a hug-shaped top follows the picture's notches instead of filling them in", async () => {
  const text = readFileSync("node_modules/twemoji-svg/dist/1f340.svg", "utf8");
  const art = { ...await makeSvg(text, "clover", "emoji"), twemoji: "1F340" };
  for (const guide of [true, false]) {
    const design = structuredClone(DEFAULT_DESIGN);
    design.shape.border = 0;
    design.fit.guide = guide;
    const artGeo = artInMm(JSON.parse(JSON.stringify(art)), design);
    const model = buildModel({ design, art, artGeo, fonts: new Map(), models: null, lockedOutline: null, tile: null });
    const k = model.grown;
    const sil = artGeo.silhouette.map((p) => p.map((q) => ({ X: q.X * k, Y: q.Y * k })));
    // The unguided clover needs local support for the socket. Its leaf
    // notches outside that support must still follow the original art.
    const permitted = guide ? sil : union(sil, offset(model.socketFoot, design.shell.wall + .5));
    const extra = area(subtract(model.lidOutline, permitted));
    assert.ok(extra < 0.03 * area(sil), `top covers ${extra.toFixed(1)} mm² outside the clover`);
    assert.ok(area(subtract(model.lidOutline, model.cavity)) < .01);
    assert.ok(area(model.outline) > area(model.cavity));
    // and the top's colour is the clover's own
    assert.equal(model.lidColor, rgbHex(art.palette[0]));
  }
});

test("emoji with tiny loose bits still build with no border", async () => {
  // unicorn, panda and tiger left empty contours at border 0, which crashed joining the islands
  for (const hex of ["1f984", "1f43c", "1f42f"]) {
    const art = { ...await makeSvg(readFileSync(`node_modules/twemoji-svg/dist/${hex}.svg`, "utf8"), hex, "emoji"), twemoji: hex.toUpperCase() };
    for (const guide of [true, false]) {
      const design = structuredClone(DEFAULT_DESIGN);
      design.shape.border = 0;
      design.fit.guide = guide;
      const model = buildModel({ design, art, artGeo: artInMm(art, design), fonts: new Map(), models: null, lockedOutline: null, tile: null });
      assert.ok(area(model.lidOutline) > 100, `${hex} guide ${guide}`);
    }
  }
});

test("transformed fills keep draw order and colour edits survive a project round trip", async () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-5 -5 10 10">
    <rect x="-5" y="-5" width="10" height="10" fill="red"/>
    <g transform="translate(-3 -3)"><rect width="6" height="6" fill="blue"/></g>
    <rect x="-1" y="-1" width="2" height="2" fill="red"/>
  </svg>`;
  const art = await makeSvg(svg, "test", "vector");
  assert.deepEqual(art.palette.map(c => c.count), [680000, 320000]);
  const merged = await retrace(art, { mapping: [0, 0] });
  assert.equal(visibleLayers(merged).length, 1);
  assert.equal(artInMm(merged, DEFAULT_DESIGN).silhouette.length, 1);
  const hidden = await retrace(merged, { mapping: [-1, 0] });
  assert.equal(artInMm(hidden, DEFAULT_DESIGN), null);
  const restored = await retrace(JSON.parse(JSON.stringify(hidden)), { mapping: [0, 1] });
  assert.deepEqual(visibleLayers(restored), art.layers);
});

test("inline styles colour a picture without the browser's style engine, which MakerLab's CSP turns off", () => {
  const picture = readSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">
    <rect width="10" height="10" fill="#111111" style="fill: #ffcc00; stroke:none"/>
    <g style="fill:#0000ff !important"><rect x="3" y="3" width="4" height="4"/></g>
    <rect width="9" height="9" style="fill:#ff0000;display:none"/>
  </svg>`);
  assert.deepEqual(picture.palette.map(rgbHex), ["#ffcc00", "#0000ff"]);
});

test("SVG holes, stroked paths, clipping and unsupported effects", () => {
  const parse = content => readSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">${content}</svg>`);
  const donut = parse('<path fill-rule="evenodd" d="M0 0H10V10H0Z M2 2H8V8H2Z"/>');
  assert.equal(donut.palette[0].count, 640000);
  const clipped = parse(`<defs><clipPath id="half"><rect width="5" height="10"/></clipPath></defs>
    <path d="M0 5H10" fill="none" stroke="#114422" stroke-width="2" clip-path="url(#half)"/>`);
  assert.equal(clipped.palette[0].count, 100000);
  assert.equal(rgbHex(clipped.palette[0]), "#114422");
  assert.equal(parse('<linearGradient id="a"/><circle fill="url(#a)" r="4"/>'), null);
});

test("projects from a tracer that no longer exists still open with every colour in place", async () => {
  // they saved separate cutouts like an SVG does, not the stacked layers of today's tracer
  const saved = {
    name: "old", source: "photo", src: "data:image/png;base64,AAAA", engine: "retired", width: 100, height: 100,
    preset: "cartoon", colors: 3, smoothing: 1, borderLabel: -1, dropBg: false, quantId: -1,
    palette: [{ r: 255, g: 0, b: 0, count: 5000 }, { r: 0, g: 0, b: 255, count: 5000 }], mapping: [0, 1],
    layers: [{ idx: 0, d: "M0 0L50 0L50 100L0 100Z" }, { idx: 1, d: "M50 0L100 0L100 100L50 100Z" }],
    recolor: {}, lift: {}, pieces: [],
  };
  const { art } = readKitItem({ name: "old", design: DEFAULT_DESIGN, art: saved }, "old");
  const geo = artInMm(art, DEFAULT_DESIGN);
  assert.equal(geo.regions.length, 2);
  const [red, blue] = geo.regions.map(r => area(r.paths));
  assert.ok(Math.abs(red / blue - 1) < 0.02, `${red} ${blue}`);
  assert.ok(Math.abs(area(geo.silhouette) / (red + blue) - 1) < 0.02);
  // merging and hiding colours needs no new trace, so the saved shapes stay as they were
  const merged = await retrace(art, { mapping: [0, 0] });
  assert.equal(visibleLayers(merged).length, 1);
  assert.deepEqual(merged.layers, art.layers);
});

test("removing the background keeps the same colour where the picture encloses it", async () => {
  // an evil eye: white background, blue disc, white ring, light blue iris, black pupil
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <rect width="100" height="100" fill="#ffffff"/><circle cx="50" cy="50" r="40" fill="#1a0a8c"/>
    <circle cx="50" cy="50" r="20" fill="#ffffff"/><circle cx="50" cy="50" r="13" fill="#7cc0f0"/><circle cx="50" cy="50" r="6" fill="#140a10"/></svg>`;
  const art = await makeSvg(svg, "eye", "vector");
  assert.ok(art.borderLabel >= 0);
  const white = art.borderLabel;
  const design = structuredClone(DEFAULT_DESIGN);
  const keep = artInMm({ ...art, dropBg: false }, design);
  const drop = artInMm({ ...art, dropBg: true }, design);
  const whiteArea = (g) => area(g.regions.find((r) => r.idx === white)?.paths ?? []);
  // the background square goes, so the outline is the blue disc...
  const disc = area(drop.silhouette), square = area(keep.silhouette);
  assert.ok(Math.abs(disc / square - Math.PI * 0.16) < 0.03, `disc ${disc} square ${square}`);
  // ...but the white ring inside the eye stays: (20² − 13²) / 40² of the disc
  const ring = whiteArea(drop) / disc;
  assert.ok(Math.abs(ring - (400 - 169) / 1600) < 0.02, `ring ${ring}`);
});

test("the shell's bottom edge can round more than the top", async () => {
  const { buildShell, bottomRadius } = await import("../lib/shell.ts");
  const { circle } = await import("../lib/geom.ts");
  const o = { height: 18, wall: 2.2, floor: 2, texture: "smooth", depth: 0, period: 4, twist: 0, soft: 0.8, band: 0 };
  const widthAt = (g, z) => { let m = 0; const a = g.attributes.position.array; for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i + 2] - z) < 1e-3) m = Math.max(m, Math.hypot(a[i], a[i + 1])); return m; };
  const plain = buildShell(circle(0, 0, 20, 128), o).body;
  const round = buildShell(circle(0, 0, 20, 128), { ...o, softBottom: 5 }).body;
  const rb = bottomRadius(5, 18, 2.2, 2);
  assert.ok(rb > 4 && rb <= 5, `radius ${rb}`);
  assert.ok(widthAt(round, 0) < widthAt(plain, 0) - 3, "the underside shrinks by the bottom radius");
  assert.ok(Math.abs(widthAt(round, 18) - widthAt(plain, 18)) < 0.05, "the top rim is unchanged");
  for (const g of [plain, round]) assert.ok(g.attributes.position.array.every(Number.isFinite));
});
