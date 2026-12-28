import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import "tsx";

const { DEFAULT_DESIGN, starterDesign } = await import("../lib/types.ts");
const { DEFAULT_CLICKER } = await import("../lib/defaultClicker.ts");
const { STARTER_IDS } = await import("../lib/starters.ts");
const { TEXTURES } = await import("../lib/shell.ts");
const { readKitItem } = await import("../lib/starterKits.ts");
const { describeUse, isProFeature, isProStarter, isProTexture, PRO_CONFIG, PRO_FEATURES, proNeeds, proUses } = await import("../lib/pro.ts");

const wall = texture => ({ ...DEFAULT_DESIGN, shell: { ...DEFAULT_DESIGN.shell, texture } });

const freeIds = STARTER_IDS.filter(id => !isProStarter(id));
const proTexture = TEXTURES.find(t => isProTexture(t.id))?.id;

// What is Pro is chosen in the dashboard, so these tests hold for any choice.
test("a plain clicker, the opening one and free 3D clickers never ask for Pro", () => {
  assert.deepEqual(proNeeds({ design: DEFAULT_DESIGN }), []);
  assert.deepEqual(proNeeds(DEFAULT_CLICKER), []);
  assert.equal(isProTexture("smooth"), false);
  for (const id of freeIds) assert.ok(!proNeeds({ design: starterDesign(id) }).includes(`starter:${id}`), id);
});

test("pro.json names only things that exist", () => {
  for (const id of PRO_CONFIG.free.starters) assert.ok(STARTER_IDS.includes(id), id);
  for (const id of PRO_CONFIG.free.textures) assert.ok(TEXTURES.some(t => t.id === id), id);
  for (const id of PRO_CONFIG.free.features) assert.ok(Object.hasOwn(PRO_FEATURES, id), id);
});

test("every way of adding a Pro feature is found", () => {
  for (const id of STARTER_IDS) assert.equal(proUses(starterDesign(id)).includes(`starter:${id}`), isProStarter(id), id);
  for (const { id } of TEXTURES) assert.deepEqual(proUses(wall(id)), isProTexture(id) ? [`texture:${id}`] : [], id);
  const message = isProFeature("message") ? ["message"] : [], feet = isProFeature("feet") ? ["feet"] : [];
  const under = patch => ({ ...DEFAULT_DESIGN, under: { ...DEFAULT_DESIGN.under, ...patch } });
  assert.deepEqual(proUses(under({ text: "hi" })), message);
  assert.deepEqual(proUses(under({ text: "  " })), []);
  assert.deepEqual(proUses(under({ feet: true })), feet);
  const lettering = surface => ({ ...DEFAULT_DESIGN, texts: [{ id: "a", text: "hi", surface }] });
  assert.deepEqual(proUses(lettering("underside")), message);
  assert.deepEqual(proUses(lettering("lid")), []);
  for (const use of ["clicker", "message", "feet", "starter:ghost", "texture:custom", ...TEXTURES.map(t => `texture:${t.id}`)]) assert.match(describeUse(use), /part of Pro\.$/);
});

test("a free kit clicker brings its own pattern along, and nothing else", { skip: !proTexture }, () => {
  const design = wall(proTexture), included = proUses(design);
  assert.deepEqual(proNeeds({ design, included }), []);
  assert.deepEqual(proNeeds({ design, included: ["texture:another"] }), included);
  // A Pro clicker stays Pro when it is changed to use only free features.
  assert.deepEqual(proNeeds({ design: wall("smooth"), pro: true }), ["clicker"]);
});

test("the dashboard changes only the choice it was asked to, and only on this computer in development", async t => {
  const root = await mkdtemp(join(tmpdir(), "clicker-pro-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "lib"));
  const file = join(root, "lib/pro.json"), free = { starters: ["egg"], textures: [], features: [] };
  await writeFile(file, JSON.stringify({ free }));
  const cwd = process.cwd();
  process.chdir(root);
  const { PATCH } = await import("../app/api/pro/route.dev.ts").finally(() => process.chdir(cwd));
  const env = process.env.NODE_ENV;
  t.after(() => { if (env === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = env; });
  const local = { host: "localhost:3000", origin: "http://localhost:3000" };
  const send = async (body, headers = local) => (await PATCH(new Request("http://localhost:3000/api/pro", { method: "PATCH", headers, body: JSON.stringify(body) }))).status;
  const stored = async () => JSON.parse(await readFile(file, "utf8")).free;
  const cat = { kind: "starters", ids: ["cat"], pro: false };
  process.env.NODE_ENV = "production";
  assert.equal(await send(cat), 403);
  process.env.NODE_ENV = "development";
  assert.equal(await send(cat, { ...local, origin: "https://example.com" }), 403);
  assert.equal(await send(cat, { host: "example.com", origin: "http://example.com" }), 403);
  for (const bad of [{}, { ...cat, ids: ["nope"] }, { ...cat, kind: "constructor" }, { ...cat, pro: "yes" }, { kind: "textures", ids: ["smooth"], pro: true }])
    assert.equal(await send(bad), 400);
  assert.deepEqual(await stored(), free);
  assert.deepEqual(await Promise.all([send(cat), send({ kind: "features", ids: ["feet"], pro: false }), send({ kind: "starters", ids: ["egg"], pro: true })]), [204, 204, 204]);
  assert.deepEqual(await stored(), { starters: ["cat"], textures: [], features: ["feet"] });
});

test("saving and opening a project keeps what is Pro and what came free", () => {
  const open = project => readKitItem(JSON.parse(JSON.stringify(project)), "x");
  const base = { v: 1, name: "a", design: wall("bubbles"), art: null }, uses = proUses(base.design);
  assert.deepEqual(open({ ...base, included: ["texture:bubbles"] }).included, ["texture:bubbles"]);
  assert.deepEqual(proNeeds(open({ ...base, included: ["texture:bubbles"] })), []);
  assert.deepEqual(proNeeds(open({ ...base, pro: true })), ["clicker", ...uses]);
  assert.deepEqual(open({ ...base, pro: "yes", included: [1] }), base);
});

test("the clicker the studio opens with is free in the kit too", async () => {
  const kit = (await Promise.all((await readdir("starter-kits")).map(async f => JSON.parse(await readFile(`starter-kits/${f}`, "utf8"))))).filter(i => i.design);
  assert.ok(!kit.find(i => i.name === "Love").pro, "the opening clicker is a copy of Love");
});
