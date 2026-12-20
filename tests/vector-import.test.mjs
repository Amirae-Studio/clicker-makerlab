import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { convertPixels } from "@visioncortex/vtracer";
import { JSDOM } from "jsdom";
import "tsx";

const { DOMParser, XMLSerializer } = new JSDOM("").window;
Object.assign(globalThis, { DOMParser, XMLSerializer });
const { readSvg } = await import("../lib/svg.ts");
const { makeSvg, optsFor, retrace } = await import("../lib/vectorize.ts");
const { vtracerOptions } = await import("../lib/vtracer.ts");
const { visibleLayers, rgbHex } = await import("../lib/colors.ts");
const { artInMm, buildModel } = await import("../lib/build.ts");
const { DEFAULT_DESIGN } = await import("../lib/types.ts");
const { area, intersect, subtract } = await import("../lib/geom.ts");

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
    if (guide) {
      // nothing of the top sticks out past the leaves: the gaps between them stay open
      // (closing the outline by the wall's width used to cover about 9% more)
      const extra = area(subtract(model.lidOutline, sil));
      assert.ok(extra < 0.03 * area(sil), `top covers ${extra.toFixed(1)} mm² outside the clover`);
    } else {
      // with no inner wall the top is the whole outline, the same shape as the shell under it
      assert.ok(area(subtract(model.lidOutline, model.outline)) + area(subtract(model.outline, model.lidOutline)) < 0.5);
    }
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

test("VTracer cutouts stay inside the image and preserve removable backgrounds", () => {
  const n = 160, rgba = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const x = i % n - 80, y = Math.floor(i / n) - 80, r = Math.hypot(x, y);
    rgba.set(r > 65 ? [255,255,255,255] : r < 20 ? [100,20,90,255] : x < 0 ? [0,200,55,255] : [255,0,0,255], 4 * i);
  }
  for (const preset of ["cartoon", "photo", "logo", "poster", "ink", "lowpoly", "pixel"]) {
    const options = vtracerOptions(preset, optsFor(preset, 4, 1));
    const result = readSvg(convertPixels(rgba, n, n, options), true);
    assert.equal(result.palette.length, 4, preset);
    assert.equal(result.borderLabel, 0, preset);
    const coverage = result.palette.reduce((sum, c) => sum + c.count, 0);
    assert.ok(coverage <= n * n + 1 && coverage > n * n * 0.99, preset);
  }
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
