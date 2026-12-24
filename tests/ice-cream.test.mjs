import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "tsx";

const { buildModel } = await import("../lib/build.ts");
const { bounds, inside, sliceMesh, area } = await import("../lib/geom.ts");
const { loadModels } = await import("../lib/models.ts");
const { loadIceCream, SCOOP_FILES } = await import("../lib/iceCreamModels.ts");
const { iceShell } = await import("../lib/iceCream.ts");
const { loadCherryMx } = await import("../lib/cherryMx.ts");
const { checkFit } = await import("../lib/fitCheck.ts");
const { migrateDesign, starterDesign } = await import("../lib/types.ts");
const { CONES, SCOOPS, TOPPINGS, SAUCES, ICE_EXPRESSIONS, RECIPES } = await import("../lib/starters.ts");

const fetched = [];
globalThis.fetch = async file => { fetched.push(file); return new Response(readFileSync("public" + file)); };
const models = await loadModels(), mx = await loadCherryMx();

async function make(starter, sculpt = {}, change = () => {}) {
  const d = structuredClone(starterDesign(starter));
  Object.assign(d.sculpt, sculpt);
  change(d);
  const saved = migrateDesign(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(saved.sculpt, d.sculpt);
  models.iceCream = await loadIceCream(saved);
  const m = buildModel({ design: saved, art: null, artGeo: null, fonts: new Map(), models, lockedOutline: null, tile: null });
  return { d: saved, m, part: key => m.parts.find(p => p.key === "sculpt-" + key) };
}

function closed(part, label = "") {
  const g = part.geo.index ? part.geo.toNonIndexed() : part.geo, p = g.attributes.position;
  const vertex = i => [p.getX(i), p.getY(i), p.getZ(i)].map(v => Math.round(v * 1000)).join(",");
  const edges = new Set();
  for (let i = 0; i < p.count; i += 3) {
    const v = [vertex(i), vertex(i + 1), vertex(i + 2)];
    for (let j = 0; j < 3; j++) if (!edges.delete(v[(j + 1) % 3] + "/" + v[j])) edges.add(v[j] + "/" + v[(j + 1) % 3]);
  }
  assert.equal(edges.size, 0, label + " " + part.key + " is closed");
}

// The moving parts stay in the bore until they are clear of the rim, and
// nothing fixed stands in their way.
function slides(m) {
  const rim = Math.max(...m.parts.filter(p => p.stage === "shell").map(p => p.geo.boundingBox.max.z));
  for (const p of m.parts) {
    const pos = p.geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (p.stage === "lid" && z <= rim + m.dims.travel) assert.ok(inside(m.cavity, x, y), p.key + " rubs the rim");
      if (p.stage === "shell" && p.key.startsWith("sculpt-") && z >= m.dims.lidZ - m.dims.travel)
        assert.ok(!inside(m.lidOutline, x, y), p.key + " blocks the button");
    }
  }
}

function sound(m, label) {
  assert.deepEqual(m.warnings, [], label);
  for (const p of m.parts) {
    assert.ok(p.geo.attributes.position.array.every(Number.isFinite), label + " " + p.key);
    closed(p, label);
  }
  slides(m);
  assert.deepEqual(checkFit(m, mx), [], label);
}

// How many square millimetres of a topping sit inside the ice cream, at every
// half millimetre up from its lowest point.
function shared(topping, ice) {
  const { min, max } = topping.geo.boundingBox, step = .4, out = [];
  for (let z = min.z + .3; z < Math.min(max.z, min.z + 8); z += .5) {
    const own = sliceMesh(topping.geo, z), around = ice.map(p => sliceMesh(p.geo, z));
    let n = 0;
    for (let x = min.x; x < max.x; x += step) for (let y = min.y; y < max.y; y += step)
      if (inside(own, x, y) && around.some(s => inside(s, x, y))) n++;
    out.push(n * step * step);
  }
  return out;
}

for (const cone of CONES) test(cone + " holds every ice cream shape", async () => {
  for (const scoop of SCOOPS) {
    const { m } = await make("icecream", { cone, scoop, twoTone: true, dippedRim: scoop === "Scoop" || scoop === "Trio" });
    sound(m, cone + " / " + scoop);
    const socket = m.parts.find(p => p.key === "socket").geo;
    // The raised switch stays buried in the solid foot.
    assert.ok(socket.boundingBox.min.z > 0);
  }
});

for (const scoop of SCOOPS) test(scoop + " takes every topping, sauce and face", async () => {
  for (const [i, topping] of TOPPINGS.entries()) {
    const sauce = SAUCES[i % SAUCES.length], face = ICE_EXPRESSIONS[(i + SCOOPS.indexOf(scoop)) % ICE_EXPRESSIONS.length];
    const { m, part } = await make("icecream", { scoop, topping, sauce, face, jimmies: 60 });
    const label = [scoop, topping, sauce, face].join(" / ");
    sound(m, label);
    assert.equal(!!part("sauce"), sauce !== "None", label);
    assert.ok(part("sprinkles").geo.attributes.position.count > 1000, label);
    // Toppings are pushed into the ice cream, never left floating above it.
    const key = { Cherry: "cherry", "Whip and cherry": "whip", Strawberry: "berry", "Wafer roll": "wafer", "Chocolate flake": "flake", Cookie: "cookie" }[topping];
    if (key) {
      const ice = m.parts.filter(p => ["crown", "second", "third", "sauce", "fold"].some(n => p.key === "sculpt-" + n));
      const held = shared(part(key), ice);
      assert.ok(Math.max(...held) > 6 && held.filter(v => v > 1).length >= 3, label + " is rooted");
    }
    if (face !== "None") assert.equal(part("face").stage, scoop === "Soft serve" || scoop === "Twist" ? "shell" : "lid");
  }
});

test("the melted cone leans in every style without touching the scoop", async () => {
  for (const [i, cone] of CONES.entries()) for (const lean of [0, 16]) {
    const { m, part } = await make("melted", { cone, lean, face: ICE_EXPRESSIONS[i + 1] });
    sound(m, cone + " " + lean);
    assert.equal(part("crown").stage, "lid");
    assert.equal(part("puddle").stage, "shell");
    assert.ok(Math.abs(part("puddle").geo.boundingBox.min.z) < .001);
  }
});

test("unusual sizes and fits still slide and clear the switch", async () => {
  const cases = [
    ["small", d => { d.shape.size = 28; }], ["large", d => { d.shape.size = 70; }],
    ["thin wall", d => { d.shell.wall = 1.2; }], ["thick wall", d => { d.shell.wall = 5; }],
    ["loose", d => { d.fit.skirtGap = .8; }], ["tall", d => { d.shell.extra = 8; }],
    ["guided", d => { d.fit.guide = true; }], ["low loop", d => { d.charm.lift = 0; }],
    ["thick floor", d => { d.under.floor = 4; }], ["feet", d => { d.under.feet = true; }],
    ["dome", d => { d.mech.kind = "dome"; }], ["moved", d => { d.shape.size = 48; d.mech = { ...d.mech, auto: false, x: 3, y: -2 }; }],
  ];
  for (const [name, change] of cases) for (const [cone, scoop] of [["Cake cone", "Double scoop"], ["Waffle cone", "Soft serve"]]) {
    const { m } = await make("icecream", { cone, scoop, dippedRim: true }, change);
    const label = [name, cone].join(" / ");
    assert.deepEqual(m.warnings, [], label);
    m.parts.forEach(p => closed(p, label));
    slides(m);
    assert.deepEqual(checkFit(m, mx).map(i => i.message), [], label);
  }
});

test("cones widen gently enough to print without supports and stand on a flat foot", async () => {
  for (const cone of CONES) {
    const { d, m } = await make("icecream", { cone });
    const R = bounds(m.outline).w / 2, bore = bounds(m.cavity).w / 2;
    const { radius } = iceShell("icecream", { R, H: m.dims.shellH, deck: m.dims.floorZ, waist: 15, base: 10, bore }, d.sculpt);
    const mean = z => Array.from({ length: 90 }, (_, i) => radius(z, i * Math.PI / 45)).reduce((a, b) => a + b) / 90;
    for (let z = 0; z < m.dims.shellH - 5; z += 1.5) assert.ok((mean(z + 1.5) - mean(z)) / 1.5 < 1.3, `${cone} at ${z}`);
    const shell = m.parts.find(p => p.key === "shell").geo;
    assert.ok(area(sliceMesh(shell, .3, "solid")) > 110, cone + " foot");
  }
});

test("recipes use known options and only the needed sculpts are downloaded", async () => {
  for (const [name, r] of Object.entries(RECIPES)) {
    assert.ok(CONES.includes(r.cone) && SCOOPS.includes(r.scoop), name);
    if (r.scoop === "Trio") assert.ok(r.third, name);
    if (r.scoop === "Double scoop" || r.twoTone) assert.ok(r.second, name);
  }
  fetched.length = 0;
  await loadIceCream(starterDesign("bunny"));
  assert.deepEqual(fetched, []);
  assert.equal(new Set(Object.values(SCOOP_FILES)).size, SCOOPS.length);
});
