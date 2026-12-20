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
const { area, intersect } = await import("../lib/geom.ts");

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
  const parts = model.parts.filter(p => p.key.startsWith("art-"));
  assert.deepEqual(parts.map(p => p.color), art.palette.map(rgbHex));
  for (const p of parts) assert.ok(p.geo.attributes.position.array.every(Number.isFinite));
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
