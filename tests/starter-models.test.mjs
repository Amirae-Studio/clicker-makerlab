import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import "tsx";

const { buildModel } = await import("../lib/build.ts");
const { loadModels } = await import("../lib/models.ts");
const { loadIceCream } = await import("../lib/iceCreamModels.ts");
const { applyChoice, isChosen, pictureName, STARTER_MODELS } = await import("../lib/starterModels.ts");
const { migrateDesign, starterDesign } = await import("../lib/types.ts");

globalThis.fetch = async file => new Response(readFileSync("public" + file));
const models = await loadModels();
const sets = Object.entries(STARTER_MODELS).flatMap(([id, all]) => Object.entries(all).map(([key, set]) => ({ id, key, set })));

test("every model choice has a picture, and every picture a choice", () => {
  const wanted = sets.flatMap(({ id, key, set }) => Object.keys(set.items).map(item => pictureName(id, key, item) + ".webp"));
  for (const name of wanted) assert.ok(existsSync("public/options/" + name), name + ": run tools/option-pictures/render.mjs");
  const drawn = Object.keys(STARTER_MODELS).flatMap(id => existsSync("public/options/" + id)
    ? readdirSync("public/options/" + id).filter(f => f.endsWith(".webp")).map(f => id + "/" + f) : []);
  assert.deepEqual(drawn.sort(), wanted.sort());
});

test("a picked choice is the only one marked, and survives saving", () => {
  for (const { id, key, set } of sets) for (const item of Object.keys(set.items)) {
    const d = applyChoice(starterDesign(id), set.items[item]);
    assert.deepEqual(Object.keys(set.items).filter(v => isChosen(d, set, v)), [item], `${id} ${key} ${item}`);
    assert.ok(isChosen(migrateDesign(JSON.parse(JSON.stringify(d))), set, item), `${id} ${key} ${item} saved`);
  }
});

test("choices shown as models change the model, not just a colour", async () => {
  // Faces and complete looks are left out to keep this quick.
  for (const { id, key, set } of sets.filter(({ key, set }) => key !== "face" && !set.shot.alone)) {
    const shapes = new Set();
    for (const item of Object.keys(set.items)) {
      const start = starterDesign(id);
      const design = applyChoice({ ...start, sculpt: { ...start.sculpt, ...set.shot.pose } }, set.items[item]);
      if (id === "icecream") models.iceCream = await loadIceCream(design);
      const m = buildModel({ design, art: null, artGeo: null, fonts: new Map(), models, lockedOutline: null, tile: null });
      const hash = createHash("sha1");
      for (const p of m.parts) hash.update(p.key).update(new Float32Array(p.geo.attributes.position.array));
      shapes.add(hash.digest("hex"));
    }
    assert.equal(shapes.size, Object.keys(set.items).length, `${id} ${key}`);
  }
});
