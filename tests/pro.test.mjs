import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import "tsx";

const { DEFAULT_DESIGN, starterDesign } = await import("../lib/types.ts");
const { DEFAULT_CLICKER } = await import("../lib/defaultClicker.ts");
const { STARTER_IDS, PLANTS } = await import("../lib/starters.ts");
const { TEXTURES } = await import("../lib/shell.ts");
const { readKitItem } = await import("../lib/starterKits.ts");
const { describeUse, isProStarter, isProTexture, proNeeds, proUses } = await import("../lib/pro.ts");

const wall = texture => ({ ...DEFAULT_DESIGN, shell: { ...DEFAULT_DESIGN.shell, texture } });

test("a plain clicker, the opening one and the free 3D clickers never ask for Pro", () => {
  assert.deepEqual(proNeeds({ design: DEFAULT_DESIGN }), []);
  assert.deepEqual(proNeeds(DEFAULT_CLICKER), []);
  const free = STARTER_IDS.filter(id => !isProStarter(id));
  assert.equal(free.length, 12 + Object.keys(PLANTS).length);
  for (const id of free) assert.deepEqual(proNeeds({ design: starterDesign(id) }), [], id);
});

test("every way of adding a Pro feature is found", () => {
  for (const id of ["ghost", "capybara", "icecream", "melted", "burger"]) assert.deepEqual(proUses(starterDesign(id)), [`starter:${id}`]);
  assert.deepEqual(TEXTURES.filter(t => !isProTexture(t.id)).map(t => t.id), ["smooth", "fluted", "scallop", "rings"]);
  for (const id of ["honeycomb", "custom"]) assert.deepEqual(proUses(wall(id)), [`texture:${id}`]);
  const message = text => ({ ...DEFAULT_DESIGN, under: { ...DEFAULT_DESIGN.under, text } });
  assert.deepEqual(proUses(message("hi")), ["message"]);
  assert.deepEqual(proUses(message("  ")), []);
  const lettering = surface => ({ ...DEFAULT_DESIGN, texts: [{ id: "a", text: "hi", surface }] });
  assert.deepEqual(proUses(lettering("underside")), ["message"]);
  assert.deepEqual(proUses(lettering("lid")), []);
  for (const use of ["clicker", "message", "starter:ghost", "texture:custom", ...TEXTURES.map(t => `texture:${t.id}`)]) assert.match(describeUse(use), /part of Pro\.$/);
});

test("a free kit clicker brings its own pattern along, and nothing else", () => {
  const design = wall("bubbles"), included = proUses(design);
  assert.deepEqual(proNeeds({ design, included }), []);
  assert.deepEqual(proNeeds({ design: wall("honeycomb"), included }), ["texture:honeycomb"]);
  // A Pro clicker stays Pro when it is changed to use only free features.
  assert.deepEqual(proNeeds({ design: wall("smooth"), pro: true }), ["clicker"]);
});

test("saving and opening a project keeps what is Pro and what came free", () => {
  const open = project => readKitItem(JSON.parse(JSON.stringify(project)), "x");
  const base = { v: 1, name: "a", design: wall("bubbles"), art: null };
  assert.deepEqual(proNeeds(open({ ...base, included: ["texture:bubbles"] })), []);
  assert.deepEqual(proNeeds(open({ ...base, pro: true })), ["clicker", "texture:bubbles"]);
  assert.deepEqual(open({ ...base, pro: "yes", included: [1] }), base);
});

test("the bundled kit has free and Pro clickers", async () => {
  const kit = (await Promise.all((await readdir("starter-kits")).map(async f => JSON.parse(await readFile(`starter-kits/${f}`, "utf8"))))).filter(i => i.design);
  assert.ok(kit.some(i => i.pro) && kit.some(i => !i.pro));
  assert.ok(!kit.find(i => i.name === "Love").pro, "the opening clicker is a copy of Love");
});
