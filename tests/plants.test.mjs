import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "tsx";

const { buildModel } = await import("../lib/build.ts");
const { loadModels } = await import("../lib/models.ts");
const { loadCherryMx } = await import("../lib/cherryMx.ts");
const { checkFit } = await import("../lib/fitCheck.ts");
const { CACTI, CACTUS_POTS, CACTUS_FLOWERS, cactusPreset, flowerPreset, FLOWERS, PLANTS, POTS } = await import("../lib/starters.ts");
const { starterDesign, migrateDesign } = await import("../lib/types.ts");
const { readKitItem } = await import("../lib/starterKits.ts");

const originalFetch = globalThis.fetch;
globalThis.fetch = async file => new Response(readFileSync("public" + file));
const [models, mx] = await Promise.all([loadModels(), loadCherryMx()]).finally(() => { globalThis.fetch = originalFetch; });

for (const id of Object.keys(PLANTS)) {
  test(id + " keeps its customised plant on the moving disc across pot profiles", () => {
    const d = starterDesign(id);
    assert.equal(d.charm.on, false);
    assert.equal(d.sculpt.pot, PLANTS[id].pot);
    for (const [i, pot] of POTS.entries()) {
      const small = i % 2 === 0;
      d.shape.size = [28, 39, 39, 90][i];
      Object.assign(d.sculpt, {
        pot, pebbles: small, flowering: !small, dots: small, pointed: small, shoots: small ? 1 : 3,
        plantHeight: small ? 75 : 125, bloom: small ? 0 : 100, ribs: small ? 6 : 14,
      });
      const { design } = readKitItem(JSON.parse(JSON.stringify({ design: d })), id);
      assert.deepEqual(design.sculpt, d.sculpt);
      const m = buildModel({ design, models, art: null, artGeo: null, lockedOutline: null, tile: null, fonts: new Map() });
      const part = name => m.parts.find(p => p.key === "sculpt-" + name);
      assert.deepEqual(m.warnings, [], pot);
      assert.deepEqual(checkFit(m, mx), [], pot);
      assert.ok(part("crown"));
      assert.equal(!!part("pebbles"), small);
      if (id === "cactus" || id === "pricklypear") {
        assert.equal(!!part("dots"), small);
        assert.equal(!!part("blossom"), !small);
      }
      for (const p of m.parts.filter(p => p.key.startsWith("sculpt-"))) {
        assert.equal(p.stage, "lid");
        assert.ok(p.geo.boundingBox.min.z > m.dims.lidZ + m.dims.lidT - .81, p.key);
        assert.ok(p.geo.attributes.position.array.every(Number.isFinite), p.key);
      }
    }
  });
}

test("plant settings from a project stay within the editor's ranges", () => {
  const d = starterDesign("cactus");
  Object.assign(d.sculpt, { pot: "Unknown", bloom: -5, plantHeight: 500, ribs: -1, shoots: 8 });
  const { pot, bloom, plantHeight, ribs, shoots } = migrateDesign(d).sculpt;
  assert.deepEqual([pot, bloom, plantHeight, ribs, shoots], ["Classic", 0, 125, 6, 3]);
});

for (const id of Object.keys(CACTI)) {
  test(id + " cactus presets and custom tops clear every pot", () => {
    const looks = [cactusPreset(id), cactusPreset(id, true)];
    for (const [i, pot] of [...looks.map(p => p.sculpt.pot), ...CACTUS_POTS].entries()) {
      const preset = looks[i] ?? looks[0];
      const d = starterDesign("cactus");
      Object.assign(d.sculpt, preset.sculpt);
      Object.assign(d.colors, preset.colors);
      if (i < looks.length) {
        assert.ok(readFileSync("public" + preset.image).length > 0);
      } else {
        const small = i % 2 === 1;
        d.shape.size = small ? 28 : 90;
        Object.assign(d.sculpt, {
          pot, pebbles: !small, flowering: true, sideFlower: !small || i === 3, cactusFlower: CACTUS_FLOWERS[i % 3], flowerSize: small ? 130 : 70,
          ribs: small ? 14 : 6, dots: true, tufts: i !== 2 && i !== 3, ribTwist: small ? -45 : 45, plantHeight: small ? 75 : 125,
        });
      }
      const { design } = readKitItem(JSON.parse(JSON.stringify({ design: d })), id);
      assert.deepEqual(design, d);
      const m = buildModel({ design, models, art: null, artGeo: null, lockedOutline: null, tile: null, fonts: new Map() });
      assert.deepEqual(m.warnings, [], pot);
      assert.deepEqual(checkFit(m, mx), [], pot);
      const moving = m.parts.filter(p => p.key.startsWith("sculpt-"));
      const has = key => moving.some(p => p.key === "sculpt-" + key);
      assert.ok(has("crown"));
      assert.equal(has("dots"), design.sculpt.dots);
      assert.equal(has("blossom"), design.sculpt.flowering);
      assert.equal(has("pollen"), design.sculpt.flowering);
      assert.equal(has("sand"), !design.sculpt.pebbles);
      const lidRadius = m.parts.find(p => p.key === "lid").geo.boundingBox.max.x;
      for (const p of moving) {
        assert.equal(p.stage, "lid");
        const pos = p.geo.attributes.position;
        for (let j = 0; j < pos.count; j++) {
          const z = pos.getZ(j);
          assert.ok(z > m.dims.lidZ + m.dims.lidT - .81, p.key);
          if (z < m.dims.shellH + m.dims.travel) {
            assert.ok(Math.hypot(pos.getX(j), pos.getY(j)) <= lidRadius + .01, id + " " + pot + " " + p.key);
          }
        }
      }
    }
  });
}

test("a saved barrel cactus opens without the new settings", () => {
  const d = starterDesign("cactus");
  for (const key of ["cactus", "playful", "tufts", "ribTwist", "cactusFlower", "flowerSize", "sideFlower"]) delete d.sculpt[key];
  Object.assign(d.sculpt, { dots: false, flowering: false, ribs: 12 });
  const { sculpt } = migrateDesign(d);
  assert.equal(sculpt.cactus, "barrel");
  assert.equal(sculpt.ribs, 12);
  assert.equal(sculpt.dots, false);
  assert.equal(sculpt.flowering, false);
});

for (const id of Object.keys(FLOWERS)) {
  test(id + " presets keep the vase trim fixed and clear the full switch stroke", () => {
    const presets = FLOWERS[id].map((_, i) => flowerPreset(id, i));
    for (const [i, look] of [...presets, presets[0], presets[0]].entries()) {
      const d = starterDesign(id);
      Object.assign(d.sculpt, look.sculpt);
      Object.assign(d.colors, look.colors);
      if (i < presets.length) {
        assert.ok(readFileSync("public" + look.image).length);
      } else {
        const small = i === presets.length;
        d.shape.size = small ? 28 : 90;
        Object.assign(d.sculpt, { pebbles: true, plantHeight: small ? 75 : 125,
          flowerSize: small ? 130 : 70, bloom: small ? 100 : 0, petalCount: small ? 3 : 6 });
      }
      const { design } = readKitItem(JSON.parse(JSON.stringify({ design: d })), id);
      assert.deepEqual(design, d);
      const m = buildModel({ design, models, art: null, artGeo: null, lockedOutline: null, tile: null, fonts: new Map() });
      assert.deepEqual(m.warnings, []);
      assert.deepEqual(checkFit(m, mx), []);
      const get = key => m.parts.find(p => p.key === key);
      if (!i) {
        assert.deepEqual(d, starterDesign(id));
        assert.ok(Math.abs(m.dims.top - (id === "rose" ? 100 : 93)) < .1);
        assert.ok(Math.abs(get("shell").geo.boundingBox.max.x * 2 - (id === "rose" ? 40 : 37.5)) < .1);
      }
      assert.equal(get("sculpt-rim").stage, "shell");
      assert.equal(get("sculpt-badge"), undefined);
      assert.equal(!!get("sculpt-stamens"), id === "tulip");
      for (const key of ["soil", "foliage", "crown"]) assert.equal(get("sculpt-" + key).stage, "lid");
      const r = get("lid").geo.boundingBox.max.x;
      const rimTop = get("sculpt-rim").geo.boundingBox.max.z;
      for (const p of m.parts.filter(p => p.key.startsWith("sculpt-"))) {
        const pos = p.geo.attributes.position;
        for (let j = 0; j < pos.count; j++) {
          const z = pos.getZ(j), radial = Math.hypot(pos.getX(j), pos.getY(j));
          if (p.stage === "shell") {
            if (z >= m.dims.lidZ - m.dims.travel) assert.ok(radial > r + .35, p.key);
          } else if (z <= rimTop + m.dims.travel) {
            assert.ok(radial <= r + .01, p.key);
          }
        }
      }
    }
  });
}

test("flower projects accept old settings and constrain out-of-range petal choices", () => {
  const d = starterDesign("rose");
  d.sculpt.heart = true;
  delete d.sculpt.flowerLook;
  delete d.sculpt.petalCount;
  d.sculpt.pot = "Bowl";
  const old = migrateDesign(d);
  assert.equal(old.sculpt.pot, "Bowl");
  assert.ok(!("heart" in old.sculpt));
  assert.equal(old.sculpt.petalCount, 5);
  Object.assign(d.sculpt, { flowerLook: -3, petalCount: 12 });
  assert.equal(migrateDesign(d).sculpt.flowerLook, 0);
  assert.equal(migrateDesign(d).sculpt.petalCount, 6);
});
