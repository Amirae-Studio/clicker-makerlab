import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import "tsx";

const { DOMParser, XMLSerializer } = new JSDOM("").window;
Object.assign(globalThis, { DOMParser, XMLSerializer });
const { makeSvg } = await import("../lib/vectorize.ts");
const { rgbHex } = await import("../lib/colors.ts");
const { artInMm, buildModel } = await import("../lib/build.ts");
const { DEFAULT_DESIGN } = await import("../lib/types.ts");

// A yellow square, a blue square inside it and a red square inside the blue.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">
  <rect width="10" height="10" fill="#ffcc00"/>
  <rect x="2" y="2" width="6" height="6" fill="#0000ff"/>
  <rect x="4" y="4" width="2" height="2" fill="#ff0000"/>
</svg>`;

async function setup(border = 0) {
  const art = await makeSvg(svg, "squares", "vector");
  const at = (hex) => art.palette.findIndex((s) => rgbHex(s) === hex);
  const design = structuredClone(DEFAULT_DESIGN);
  design.shape.border = border;
  design.relief.style = "steps";
  const build = (a) => buildModel({ design, art: a, artGeo: artInMm(JSON.parse(JSON.stringify(a)), design), fonts: new Map(), models: null, lockedOutline: null, tile: null });
  const artParts = (m) => m.parts.filter((p) => p.key.startsWith("art-"));
  return { art, at, build, artParts };
}

test("a piece recoloured to the colour around it joins that colour's part", async () => {
  const { art, at, build, artParts } = await setup();
  const before = artParts(build(art));
  assert.deepEqual(before.map((p) => p.color).sort(), ["#0000ff", "#ff0000"]);

  const model = build({ ...art, recolor: { [at("#ff0000")]: "#0000ff" } });
  const parts = artParts(model);
  assert.equal(parts.length, 1, "red and blue should print as one blue part");
  assert.equal(parts[0].color, "#0000ff");
  assert.deepEqual(parts[0].members.map((m) => m.idx).sort(), [at("#0000ff"), at("#ff0000")].sort());
  // one solid top, no seam between the two: the part's top sits at the blue height everywhere
  const pos = parts[0].geo.attributes.position;
  let top = -Infinity;
  for (let i = 0; i < pos.count; i++) top = Math.max(top, pos.getZ(i));
  const blueTop = Math.max(...before.filter((p) => p.color === "#0000ff").map((p) => { p.geo.computeBoundingBox(); return p.geo.boundingBox.max.z; }));
  assert.ok(Math.abs(top - blueTop) < 1e-4);
  // the 2D preview keeps both pieces so either can still be picked
  assert.equal(model.regions.length, 3);
});

test("a piece in the top's colour never merges into the top", async () => {
  const { art, at, build, artParts } = await setup();
  // no border: the yellow is the button top itself, so the yellow piece stays raised on it
  const pieces = [{ idx: at("#0000ff"), x: 250, y: 250, color: "#ffcc00" }];
  assert.deepEqual(artParts(build({ ...art, pieces })).map((p) => p.color).sort(), ["#ff0000", "#ffcc00"]);
});

test("with a border, a matching piece joins the raised main colour, which stays off the top", async () => {
  const { art, at, build, artParts } = await setup(1.2);
  const pieces = [{ idx: at("#0000ff"), x: 250, y: 250, color: "#ffcc00" }];
  const parts = artParts(build({ ...art, pieces }));
  assert.deepEqual(parts.map((p) => p.color).sort(), ["#ff0000", "#ffcc00"]);
  assert.equal(parts.find((p) => p.color === "#ffcc00").members.length, 2);
  // a piece lifted on purpose stays its own part
  const lifted = artParts(build({ ...art, pieces: [{ ...pieces[0], lift: 0.4 }] }));
  assert.equal(lifted.filter((p) => p.color === "#ffcc00").length, 2);
});
