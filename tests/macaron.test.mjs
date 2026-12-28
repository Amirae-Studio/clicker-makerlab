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
const { bounds, edgeDist, inside } = await import("../lib/geom.ts");
const { macaronOutline } = await import("../lib/macaron.ts");
const { migrateDesign, starterDesign } = await import("../lib/types.ts");
const { bakeMacaron, BISCUITS, CREAMS, DRIZZLES, GARNISHES, ICE_EXPRESSIONS, macaronFilaments, MACARONS, surpriseMacaron } = await import("../lib/starters.ts");
const models = await loadModels();
const mx = await loadCherryMx().finally(() => { globalThis.fetch = originalFetch; });

function make(sculpt = {}, edit = () => {}) {
  const d = starterDesign("macaron");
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

// Layers follow the outline of the biscuit, round or not. So measure how far
// inside that outline things are. What is fixed has to be further in than all
// that passes it, and the core has to stay in the bore.
function slides(d, m, label) {
  const { travel, lidZ, shellH } = m.dims, bore = bounds(m.cavity).w / 2;
  const frame = { R: bounds(m.outline).w / 2, H: shellH, bore, hem: lidZ, travel, gap: d.fit.skirtGap };
  const outline = macaronOutline(frame, d.sculpt), round = d.sculpt.biscuit === "Round" && bounds(outline).w / 2;
  const depth = (x, y) => round ? round - Math.hypot(x, y) : (inside(outline, x, y) ? 1 : -1) * Math.abs(edgeDist(outline, x, y));
  const least = [], sleeve = bore + 1.2;
  for (const p of m.parts.filter(p => p.stage === "shell" && p.key !== "charm" && p.key !== "socket")) {
    const pos = p.geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), r = Math.hypot(x, y);
      if (z <= lidZ - travel) continue;
      assert.ok(r > bore - .06, `${label} ${p.key} reaches into the bore at ${r.toFixed(2)}`);
      if (p.key === "shell") { assert.ok(r < sleeve + .01 && z <= shellH + .001, label + " sleeve"); continue; }
      const at = Math.floor(z * 10);
      least[at] = Math.min(least[at] ?? Infinity, depth(x, y));
    }
  }
  for (let i = least.length - 2; i >= 0; i--) least[i] = Math.min(least[i] ?? Infinity, least[i + 1] ?? Infinity);
  for (const p of m.parts.filter(p => p.stage === "lid")) {
    const pos = p.geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), r = Math.hypot(x, y);
      assert.ok(z > lidZ - .01, `${label} ${p.key} hangs below the print bed`);
      if (z > shellH + travel || r < bore - .1) continue;
      assert.ok(r > sleeve + .1, `${label} ${p.key} rubs on the sleeve at ${z.toFixed(1)}`);
      const free = (least[Math.floor((z - travel) * 10)] ?? Infinity) - depth(x, y);
      assert.ok(free > .1, `${label} ${p.key} rubs at ${z.toFixed(1)}: ${free.toFixed(2)}`);
    }
  }
}

function sound({ d, m }, label) {
  assert.deepEqual(m.warnings, [], label);
  for (const p of m.parts) {
    assert.ok(p.geo.attributes.position.array.every(Number.isFinite), label + " " + p.key);
    closed(p, label);
  }
  slides(d, m, label);
  assert.deepEqual(checkFit(m, mx).map(i => i.message), [], label);
}

test("every flavour makes a closed macaron that slides", () => {
  for (const [name, recipe] of Object.entries(MACARONS)) {
    const [sculpt, colors] = bakeMacaron(recipe);
    const made = make(sculpt, d => Object.assign(d.colors, colors)), { part } = made;
    sound(made, name);
    assert.ok(macaronFilaments(recipe) <= 4, name);
    assert.equal(part("crown").color, BISCUITS[recipe.biscuit]);
    assert.equal(!!part("drizzle"), !!recipe.drizzle, name);
    assert.equal(!!part("jam"), recipe.cream === "Jam", name);
    assert.equal(!!part("berries"), recipe.cream === "Raspberries", name);
    assert.equal(!!part("nuts"), recipe.garnish === "Nuts", name);
  }
});

test("both shapes take every filling, topping and face", () => {
  const garnishes = Object.keys(GARNISHES);
  for (const biscuit of ["Round", "Heart"]) for (const [i, face] of ICE_EXPRESSIONS.entries()) {
    const options = { biscuit, face, cream: CREAMS[i % CREAMS.length], garnish: garnishes[(i + 1) % garnishes.length], drizzle: DRIZZLES[i % 3], filling: [4.5, 8, 6][i % 3], sprinkles: [60, 4][i % 2] };
    const made = make(options), { part } = made;
    sound(made, JSON.stringify(options));
    assert.equal(!!part("face"), face !== "None");
  }
});

test("the biscuit clears the filling at every size, wall, gap and travel", () => {
  for (const biscuit of ["Round", "Heart"]) {
    for (const size of [28, 38, 60, 90]) sound(make({ biscuit }, d => { d.shape.size = size; }), `${biscuit} ${size} mm`);
    for (const wall of [1.2, 5]) for (const gap of [.2, 1.5])
      sound(make({ biscuit }, d => { d.shell.wall = wall; d.fit.skirtGap = gap; }), `${biscuit} wall ${wall} gap ${gap}`);
    for (const travel of [4, 7]) {
      const { d, m } = make({ biscuit }, d => { d.fit.travel = travel; });
      slides(d, m, `${biscuit} travel ${travel}`);
    }
    sound(make({ biscuit }, d => { d.shell.extra = 6; }), biscuit + " taller");
  }
});

test("no neck shows, and the biscuits match", () => {
  for (const biscuit of ["Round", "Heart"]) {
    const { m, part } = make({ biscuit });
    const upper = part("crown").geo.boundingBox, lower = part("biscuit").geo.boundingBox, filling = part("filling").geo;
    assert.ok(Math.abs(upper.min.z - m.dims.lidZ) < .02);
    assert.ok(Math.abs(upper.max.x - lower.max.x) < .6);
    // Between the biscuits the filling is nearly as wide as they are, and it
    // still reaches into the upper one.
    const pos = filling.attributes.position;
    let wide = 0;
    for (let i = 0; i < pos.count; i++) if (pos.getZ(i) > lower.max.z + 1.4 && pos.getZ(i) < upper.min.z) wide = Math.max(wide, pos.getX(i));
    assert.ok(wide > .85 * upper.max.x, `${wide} / ${upper.max.x}`);
    assert.ok(filling.boundingBox.max.z > upper.min.z + .5);
    // A real one is a little over half as tall as it is wide.
    const ratio = m.dims.top / (upper.max.x - upper.min.x);
    assert.ok(ratio > .45 && ratio < .65, String(ratio));
  }
});

test("surprise me gives a different, valid macaron every time", () => {
  let n = 7;
  const random = () => (n = n * 16807 % 2147483647) / 2147483647;
  const seen = new Set(), used = { cream: new Set(), garnish: new Set(), drizzle: new Set(), shape: new Set() };
  for (let i = 0; i < 300; i++) {
    const recipe = surpriseMacaron(random), [sculpt, colors] = bakeMacaron(recipe);
    seen.add(JSON.stringify(recipe));
    for (const key of Object.keys(used)) used[key].add(recipe[key]);
    for (const color of Object.values(colors)) assert.match(color, /^#[0-9a-f]{6}$/);
    assert.notEqual(colors.cream, colors.lid);
    if (i >= 8) continue;
    const made = make(sculpt, d => Object.assign(d.colors, colors));
    sound(made, JSON.stringify(recipe));
    const filaments = new Set(made.m.parts.filter(p => p.print).map(p => p.color)).size;
    assert.ok(filaments <= 4 && filaments === macaronFilaments(recipe), `${filaments} filaments: ${JSON.stringify(recipe)}`);
  }
  assert.ok(seen.size > 280);
  assert.deepEqual(Object.values(used).map(s => s.size), [CREAMS.length, Object.keys(GARNISHES).length, DRIZZLES.length, 2]);
});

test("a macaron saved before toppings keeps its sprinkles", () => {
  const old = JSON.parse(JSON.stringify(starterDesign("macaron")));
  for (const key of ["biscuit", "cream", "drizzle", "garnish"]) delete old.sculpt[key];
  Object.assign(old.sculpt, { sprinkles: 12, filling: 2.5, face: "Shy" });
  const saved = migrateDesign(old);
  assert.equal(saved.sculpt.garnish, "Sprinkles");
  assert.equal(saved.sculpt.biscuit, "Round");
  const m = buildModel({ design: saved, art: null, artGeo: null, fonts: new Map(), models, lockedOutline: null, tile: null });
  sound({ d: saved, m }, "old");
  assert.equal(migrateDesign({ ...old, sculpt: { ...old.sculpt, sprinkles: 0 } }).sculpt.garnish, "None");
});

test("the loop hangs from the lower biscuit", () => {
  for (const biscuit of ["Round", "Heart"]) for (const angle of [0, 90, 200]) {
    const made = make({ biscuit }, d => { Object.assign(d.charm, { on: true, angle }); }), { m, part } = made;
    sound(made, `${biscuit} loop ${angle}`);
    assert.ok(m.parts.find(p => p.key === "charm").geo.boundingBox.max.z < part("biscuit").geo.boundingBox.max.z);
  }
});
