import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { BoxGeometry, Box3, Vector3 } from "three";
import "tsx";

const { DEFAULT_DESIGN, starterDesign } = await import("../lib/types.ts");
const { KIT_CATEGORIES, readKitItem } = await import("../lib/starterKits.ts");
const { previewScene } = await import("../lib/clickerPreview.ts");

test("thumbnail fits the assembled parts and preserves their colours without changing editor geometry", () => {
  const parts = [
    { stage: "shell", color: "#f83785", geo: new BoxGeometry(40, 30, 15) },
    { stage: "lid", color: "#ffca11", geo: new BoxGeometry(35, 28, 5).translate(0, 0, 12) },
    { stage: "shell", color: "#181818", geo: new BoxGeometry(8, 8, 3).translate(24, 14, 4) },
    { stage: "support", color: "#ffffff", geo: new BoxGeometry(160, 160, 1) },
  ];
  const input = parts[1].geo.attributes.position.array.slice();
  for (const design of [DEFAULT_DESIGN, starterDesign("bunny")]) {
    const { scene, view, dispose } = previewScene({ parts }, design);
    const group = scene.children.find(o => o.isGroup);
    assert.deepEqual(group.children.map(m => "#" + m.material.color.getHexString()), parts.slice(0, 3).map(p => p.color));
    const bounds = new Box3().setFromObject(group, true);
    assert.ok(bounds.getCenter(new Vector3()).length() < 1e-5);
    assert.ok(bounds.max.x < view.right && bounds.max.y < view.top);
    assert.ok(Math.max(bounds.max.x / view.right, bounds.max.y / view.top) > .85);
    dispose();
  }
  assert.deepEqual(parts[1].geo.attributes.position.array, input);
});

test("project snapshots preserve sculpt settings and frozen outlines", () => {
  const design = starterDesign("bunny");
  design.shape.size = 56;
  assert.deepEqual(readKitItem({ design, name: "Bun" }, "fallback"), { v: 1, design, name: "Bun", art: null });
  const locked = [[{ X: 0, Y: 0 }, { X: 12, Y: 5 }, { X: 8, Y: 15 }]];
  const frozen = { ...DEFAULT_DESIGN, shape: { ...DEFAULT_DESIGN.shape, lock: true } };
  assert.deepEqual(readKitItem({ design: frozen, locked }, "Frozen").locked, locked);
  assert.equal(readKitItem({ design: {}, art: null }, "bad"), null);
  assert.equal(readKitItem({ design: frozen, art: {} }, "bad"), null);
});

test("the gallery discovers drop-ins, saves independent copies, and deletes only selected kit files", async t => {
  const root = await mkdtemp(join(tmpdir(), "clicker-kits-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const cwd = process.cwd();
  const folder = join(root, "starter-kits");
  await mkdir(folder);
  const dot = { v: 1, name: "Dot", design: DEFAULT_DESIGN, art: null };
  await writeFile(join(folder, "dot.json"), JSON.stringify(dot));
  await writeFile(join(folder, "drawing.json"), JSON.stringify({ name: "Drawing", svg: '<svg viewBox="0 0 10 10"><circle r="5"/></svg>' }));
  await writeFile(join(folder, "bad.json"), "{");
  await writeFile(join(root, "outside.json"), JSON.stringify(dot));
  await symlink(join(root, "outside.json"), join(folder, "link.json"));
  process.chdir(root);
  const { GET, POST, PATCH, DELETE } = await import("../app/api/starter-kits/route.ts").finally(() => process.chdir(cwd));
  const url = "http://localhost:3000/api/starter-kits";
  const list = async () => (await GET()).json();
  const headers = { host: "localhost:3000", origin: "http://localhost:3000" };
  const save = (data, h = headers) => POST(new Request(url, { method: "POST", headers: h, body: JSON.stringify(data) }));
  const remove = id => DELETE(new Request(url + "?id=" + encodeURIComponent(id), { method: "DELETE", headers }));
  assert.deepEqual(await list(), [{ id: "dot.json", ...dot }], "drawings and broken files are not clickers");
  const project = { v: 1, name: "../My star", design: DEFAULT_DESIGN, art: null };
  await writeFile(join(folder, "my star.makerlab.json"), JSON.stringify(project));
  assert.deepEqual(await list(), [{ id: "dot.json", ...dot }, { id: "my star.makerlab.json", ...project }]);

  const env = process.env.NODE_ENV;
  t.after(() => { if (env === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = env; });
  process.env.NODE_ENV = "production";
  assert.equal((await save(project)).status, 403);
  assert.equal((await remove("dot.json")).status, 403);
  process.env.NODE_ENV = "development";
  assert.equal((await save(project, { ...headers, origin: "https://example.com" })).status, 403);
  assert.equal((await save({})).status, 400);
  for (const id of ["../outside.json", "bad.json", "link.json"]) assert.equal((await remove(id)).status, 404);

  const snapshot = { ...project, category: "Sea creatures", preview: "data:image/webp;base64,UklGRg==" };
  const { id } = await (await save(snapshot)).json();
  assert.match(id, /^my-star-[a-f0-9]+\.json$/);
  assert.deepEqual(JSON.parse(await readFile(join(folder, id), "utf8")), snapshot);
  assert.equal((await list()).find(item => item.id === id).category, "Sea creatures");
  assert.equal((await list()).find(item => item.id === id).preview, snapshot.preview);
  const patch = (target, pro, h = headers) => PATCH(new Request(url + "?id=" + encodeURIComponent(target), { method: "PATCH", headers: h, body: JSON.stringify({ pro }) }));
  const stored = async () => JSON.parse(await readFile(join(folder, id), "utf8"));
  assert.equal((await patch(id, true)).status, 204);
  assert.deepEqual(await stored(), { ...snapshot, pro: true });
  assert.equal((await list()).find(item => item.id === id).pro, true);
  assert.equal((await patch(id, false)).status, 204);
  assert.deepEqual(await stored(), snapshot);
  assert.equal((await patch(id, "yes")).status, 400);
  assert.equal((await patch(id, true, { ...headers, origin: "https://example.com" })).status, 403);
  for (const target of ["../outside.json", "link.json", "drawing.json"]) assert.equal((await patch(target, true)).status, 404);
  const proId = (await (await save({ ...project, pro: true })).json()).id;
  assert.equal(JSON.parse(await readFile(join(folder, proId), "utf8")).pro, true);
  assert.equal((await remove(proId)).status, 204);
  assert.notEqual((await (await save(project)).json()).id, id);
  assert.equal((await list()).length, 4);
  assert.equal((await remove(id)).status, 204);
  assert.equal((await remove("dot.json")).status, 204);
  assert.equal((await list()).length, 2);
  assert.ok(!(await readdir(folder)).includes(id));
});

test("every bundled clicker has a known category, and unknown ones are dropped", async () => {
  for (const file of await readdir("starter-kits")) {
    const data = JSON.parse(await readFile(join("starter-kits", file), "utf8"));
    if (data.design) assert.ok(KIT_CATEGORIES.includes(data.category), `${file}: ${data.category}`);
  }
  assert.equal(readKitItem({ design: DEFAULT_DESIGN, category: "Dinosaurs" }, "x").category, undefined);
});
