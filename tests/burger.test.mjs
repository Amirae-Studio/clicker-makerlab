import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "tsx";

const originalFetch = globalThis.fetch;
globalThis.fetch = async file => new Response(await readFile(new URL("../public" + file, import.meta.url)));
const { loadModels } = await import("../lib/models.ts");
const { loadCherryMx } = await import("../lib/cherryMx.ts");
const { checkFit } = await import("../lib/fitCheck.ts");
const { buildModel } = await import("../lib/build.ts");
const { inside } = await import("../lib/geom.ts");
const { migrateDesign, starterDesign } = await import("../lib/types.ts");
const { BUNS, BURGER_MENU, CHEESES, ICE_EXPRESSIONS, PATTIES, SLICES } = await import("../lib/starters.ts");
const models = await loadModels();
const mx = await loadCherryMx().finally(() => { globalThis.fetch = originalFetch; });

function make(sculpt = {}, edit = () => {}) {
  const d = starterDesign("burger");
  Object.assign(d.sculpt, sculpt);
  edit(d);
  const saved = migrateDesign(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(saved.sculpt, d.sculpt);
  const m = buildModel({ design: saved, art: null, artGeo: null, fonts: new Map(), models, lockedOutline: null, tile: null });
  return { d: saved, m, part: name => m.parts.find(p => p.key === "sculpt-" + name) };
}

function closed(part, label) {
  const p = part.geo.attributes.position, edges = new Set();
  const vertex = i => [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1000)).join(",");
  for (let i = 0; i < p.count; i += 3) {
    const v = [vertex(i), vertex(i + 1), vertex(i + 2)];
    for (let j = 0; j < 3; j++) {
      const a = v[j], b = v[(j + 1) % 3];
      if (!edges.delete(b + "/" + a)) edges.add(a + "/" + b);
    }
  }
  assert.equal(edges.size, 0, label + " " + part.key);
}

// Every moving point outside the rim has to stay outside all that it passes.
function slides(m, label) {
  const { travel, lidZ, shellH } = m.dims, widest = [];
  for (const p of m.parts.filter(p => p.stage === "shell" && p.key !== "charm")) {
    const pos = p.geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const at = Math.floor(pos.getZ(i) * 10);
      widest[at] = Math.max(widest[at] ?? 0, Math.hypot(pos.getX(i), pos.getY(i)));
    }
  }
  for (let i = widest.length - 2; i >= 0; i--) widest[i] = Math.max(widest[i] ?? 0, widest[i + 1] ?? 0);
  for (const p of m.parts.filter(p => p.stage === "lid")) {
    const pos = p.geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      assert.ok(z > lidZ - .01, `${label} ${p.key} hangs below the print bed`);
      if (z > shellH + travel || inside(m.cavity, x, y)) continue;
      const r = Math.hypot(x, y), passed = widest[Math.floor((z - travel) * 10)] ?? 0;
      assert.ok(r > passed + .19, `${label} ${p.key} rubs at ${z.toFixed(1)}: ${r.toFixed(2)} / ${passed.toFixed(2)}`);
    }
  }
}

function sound(m, label) {
  assert.deepEqual(m.warnings, [], label);
  for (const p of m.parts) {
    assert.ok(p.geo.attributes.position.array.every(Number.isFinite), label + " " + p.key);
    closed(p, label);
  }
  slides(m, label);
  assert.deepEqual(checkFit(m, mx).map(i => i.message), [], label);
}

test("every patty, slice and face makes a closed burger that slides", () => {
  const patties = Object.keys(PATTIES), slices = Object.keys(SLICES);
  for (const [i, face] of ICE_EXPRESSIONS.entries()) {
    const options = { face, patty: patties[i % 3], slices: slices[(i + (i / 3 | 0)) % 3], cheese: i % 4 !== 1, lettuce: i % 3 !== 2, pickles: i % 2 === 0, seeds: [0, 48, 28][i % 3] };
    const { m, part } = make(options);
    sound(m, JSON.stringify(options));
    assert.equal(!!part("cheese"), options.cheese);
    assert.equal(!!part("lettuce"), options.lettuce);
    assert.equal(!!part("pickles"), options.pickles);
    assert.equal(!!part("seeds"), options.seeds > 0);
    assert.equal(!!part("face"), face !== "None");
  }
});

test("the patty clears the slices at every size, wall, gap and travel", () => {
  for (const size of [28, 38, 60, 90]) sound(make({}, d => { d.shape.size = size; }).m, size + " mm");
  for (const wall of [1.2, 5]) for (const gap of [.2, 1.5])
    sound(make({}, d => { d.shell.wall = wall; d.fit.skirtGap = gap; }).m, `wall ${wall} gap ${gap}`);
  for (const travel of [4, 7]) slides(make({}, d => { d.fit.travel = travel; }).m, "travel " + travel);
  sound(make({}, d => { d.shell.extra = 6; }).m, "taller");
});

test("the button hides the rim and stands flat on the print bed", () => {
  const { m, part } = make();
  const patty = part("patty").geo.boundingBox, slices = part("slices").geo.boundingBox;
  assert.ok(patty.min.z < m.dims.shellH - 4);
  assert.ok(Math.abs(patty.min.z - m.dims.lidZ) < .02);
  // The stack under the patty is nearly as wide as the patty, so no stem shows.
  const pos = part("slices").geo.attributes.position, rest = patty.min.z - m.dims.travel;
  let stack = 0, wide = 0;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    wide = Math.max(wide, r);
    if (pos.getZ(i) > rest && pos.getZ(i) < patty.min.z) stack = Math.max(stack, r);
  }
  assert.ok(stack > .84 * patty.max.x, `${stack} / ${patty.max.x}`);
  assert.ok(wide > .92 * patty.max.x, `${wide} / ${patty.max.x}`);
  // Still inside the patty at rest, so the stroke never opens a gap.
  assert.ok(slices.max.z > patty.min.z + .2);
});

test("the button lands on the lower slices with little play", () => {
  const { d, m, part } = make();
  assert.equal(d.fit.skirtGap, .3);
  const pos = part("slices").geo.attributes.position, patty = part("patty").geo.attributes.position, { lidZ } = m.dims;
  // Under the foot of the patty, after the 4 mm that a switch moves.
  let hole = Infinity, seat = 0, plug = 0;
  for (let i = 0; i < patty.count; i++) if (patty.getZ(i) < lidZ + .5) hole = Math.min(hole, Math.hypot(patty.getX(i), patty.getY(i)));
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    if (r < hole) { if (pos.getZ(i) > lidZ - 3) plug = Math.max(plug, r); } else seat = Math.max(seat, pos.getZ(i));
  }
  assert.ok(lidZ - 4 - seat > .2 && lidZ - 4 - seat < .75, `${lidZ - 4 - seat} mm left at the bottom`);
  assert.ok(hole - plug > .3 && hole - plug < .8, `${hole - plug} mm around the slices`);
});

test("the sesame count is kept and leaves the face free", () => {
  const triangles = n => make({ seeds: n }).part("seeds").geo.attributes.position.count;
  const one = triangles(1);
  for (const n of [10, 28, 48]) assert.ok(triangles(n) / one >= .85 * n && triangles(n) / one <= n, `${triangles(n) / one} of ${n}`);
});

test("the loop hangs from the bottom bun", () => {
  for (const angle of [0, 90, 200]) {
    const { m, part } = make({}, d => { Object.assign(d.charm, { on: true, angle }); });
    sound(m, "loop " + angle);
    const loop = m.parts.find(p => p.key === "charm").geo.boundingBox;
    assert.ok(loop.min.z >= -.01 && loop.max.z <= part("slices").geo.boundingBox.min.z + 1, `${loop.min.z} ${loop.max.z}`);
    assert.ok(loop.max.z < m.dims.lidZ - m.dims.travel);
  }
});

test("the menu uses known options", () => {
  for (const [name, o] of Object.entries(BURGER_MENU)) {
    assert.ok(BUNS[o.bun] && PATTIES[o.patty] && SLICES[o.slices] && (!o.cheese || CHEESES[o.cheese]), name);
    assert.ok(ICE_EXPRESSIONS.includes(o.face), name);
    const { patty, slices, lettuce, seeds, face } = o;
    sound(make({ patty, slices, lettuce, seeds, face, cheese: !!o.cheese }).m, name);
  }
});
