/**
 * Renders the pictures on the visual options in the sidebar (public/options/)
 * from real models, so each one shows what that setting prints.
 *
 *   node tools/option-pictures/render.mjs
 *
 * then open http://localhost:5199 and wait for "done". Run it again after a
 * change to the caps, shells or 3D clickers that makes the pictures out of date.
 * ONLY=icecream/ draws just the pictures whose name starts with that.
 * Add GALLERY=icecream to also render its default gallery thumbnail.
 * Both accept lists, e.g. ONLY=latte/,cocoa/ GALLERY=latte,cocoa
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Box3, ShapeGeometry } from "three";
import { build as bundle } from "vite";
import "tsx";
import { cover } from "./view.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const root = fileURLToPath(new URL("../../", import.meta.url));
const out = process.env.OUT ?? root + "public/options/";
const { artInMm, buildModel } = await import("../../lib/build.ts");
const { sliceMesh, toShapes } = await import("../../lib/geom.ts");
const { loadModels } = await import("../../lib/models.ts");
const { readKitItem } = await import("../../lib/starterKits.ts");
const { DEFAULT_DESIGN, starterDesign } = await import("../../lib/types.ts");
const { loadIceCream } = await import("../../lib/iceCreamModels.ts");
const { applyChoice, pictureName, STARTER_MODELS } = await import("../../lib/starterModels.ts");
const { starterDirection } = await import("../../lib/starters.ts");

// Vite needs the real one for its bundle.
const realFetch = globalThis.fetch;
const local = (load) => { globalThis.fetch = async (file) => new Response(readFileSync(root + "public" + file)); return load().finally(() => { globalThis.fetch = realFetch; }); };
const models = await local(loadModels);

const kit = process.env.KIT ?? "fox-ef79afaa";
const { art } = readKitItem(JSON.parse(readFileSync(`${root}starter-kits/${kit}.json`, "utf8")), kit);
const SHELL = "#7fd0c3", PLATE = "#fff1cf", CUT = "#f0709c";

/** One picture: what differs from the default clicker, which parts to show and where the camera is. */
const top = [-.25, .42, 1], over = [-.3, .8, 1], cap = [-.35, .5, 1];
const inset = { fit: { guide: false, mxClearance: true } };
const PICTURES = {
  "type-fitted": { ...inset, relief: { base: true }, dir: top },
  "type-raised": { fit: { guide: true }, relief: { base: true }, dir: top },
  "top-picture": { ...inset, relief: { base: true }, dir: cap, stage: "lid" },
  "top-plate": { ...inset, relief: { base: false }, shape: { border: 2.2 }, dir: cap, stage: "lid" },
  "shell-hollow": { ...inset, shape: { size: 54 }, shell: { fill: false }, dir: over, stage: "shell", cut: true },
  "shell-filled": { ...inset, shape: { size: 54 }, shell: { fill: true }, dir: over, stage: "shell", cut: true },
};

const flat = (p) => {
  const geo = p.geo.index ? p.geo.toNonIndexed() : p.geo;
  if (!geo.attributes.normal) geo.computeVertexNormals();
  return { key: p.key, color: p.color, pos: geo.attributes.position.array, nrm: geo.attributes.normal.array };
};

/** Draws one of PICTURES: the fox clicker with some settings changed. */
function option({ dir, stage, cut, ...change }) {
  const design = structuredClone(DEFAULT_DESIGN);
  for (const [key, value] of Object.entries(change)) Object.assign(design[key], value);
  Object.assign(design.colors, { shell: SHELL, lid: PLATE });
  const m = buildModel({ design, art, artGeo: artInMm(art, design), fonts: new Map(), models, lockedOutline: null, tile: null });
  const parts = m.parts.filter((p) => (stage ? p.stage === stage : p.stage === "shell" || p.stage === "lid")).map(flat);
  if (!cut) return { dir, parts };
  // Cut through the middle of the switch, and close the cut so the walls look solid.
  const y = m.mech[1] + .0137;
  const faces = m.parts.filter((p) => p.stage === stage).flatMap((p) => {
    const geo = new ShapeGeometry(toShapes(sliceMesh(p.geo.clone().rotateX(Math.PI / 2), y))).toNonIndexed();
    const a = geo.attributes.position, pos = [];
    for (let i = 0; i < a.count; i++) pos.push(a.getX(i), y, -a.getY(i));
    return pos.length ? [{ color: CUT, face: true, pos, nrm: pos.map((_, i) => (i % 3 === 1 ? -1 : 0)) }] : [];
  });
  return { dir, cut: y, parts: [...parts, ...faces] };
}

/** One choice of a 3D clicker, on an otherwise untouched one. */
async function choice(starter, { items, shot }, item) {
  const start = starterDesign(starter);
  const design = applyChoice({ ...start, sculpt: { ...start.sculpt, ...shot.pose }, charm: { ...start.charm, on: false } }, items[item]);
  if (starter === "icecream") models.iceCream = await local(() => loadIceCream(design));
  const m = buildModel({ design, art: null, artGeo: null, fonts: new Map(), models, lockedOutline: null, tile: null });
  const named = (list) => (p) => list.includes(p.key.replace("sculpt-", ""));
  const parts = m.parts.filter((p) => (p.stage === "shell" || p.stage === "lid") && (!shot.stage || p.stage === shot.stage)).map(flat);
  const dir = shot.dir ?? starterDirection(starter);
  const frame = new Box3();
  for (const p of shot.focus ? parts.filter(named(shot.focus)) : parts) cover(frame, dir, p.pos);
  return { dir, parts, frame, close: !!shot.focus };
}

const frames = new Map();
/** Pictures of the same set share a frame, so a bigger one looks bigger. */
async function framed(starter, set, item) {
  const picture = await choice(starter, set, item);
  if (set.shot.alone) return picture;
  if (!frames.has(set)) {
    const all = new Box3();
    for (const other of Object.keys(set.items)) all.union((await choice(starter, set, other)).frame);
    frames.set(set, all);
  }
  return { ...picture, frame: frames.get(set) };
}

const jobs = new Map(Object.entries(PICTURES).map(([name, change]) => [name, () => option(change)]));
for (const [starter, sets] of Object.entries(STARTER_MODELS)) for (const [key, set] of Object.entries(sets)) for (const item of Object.keys(set.items))
  jobs.set(pictureName(starter, key, item), () => framed(starter, set, item));
const prefixes = (process.env.ONLY ?? "").split(",");
for (const name of jobs.keys()) if (!prefixes.some(prefix => name.startsWith(prefix))) jobs.delete(name);

for (const gallery of (process.env.GALLERY ?? "").split(",")) if (Object.hasOwn(STARTER_MODELS, gallery))
  jobs.set("gallery-" + gallery, () => choice(gallery, { items: { default: {} }, shot: {} }, "default"));

/** A line of JSON, then the vertices: these models are too big to send as text. */
async function pack({ parts, ...view }) {
  const head = { ...view, parts: parts.map(({ color, face, pos }) => ({ color, face, length: pos.length })) };
  return Buffer.concat([Buffer.from(JSON.stringify(head) + "\n"), ...parts.flatMap((p) => [p.pos, p.nrm].map((a) => Buffer.from(new Float32Array(a).buffer)))]);
}

const { output } = (await bundle({
  configFile: false, logLevel: "warn", root: here,
  build: { write: false, rollupOptions: { input: here + "page.js", output: { format: "es" } } },
}));
const script = output.find((f) => f.type === "chunk").code;

createServer(async (req, res) => {
  const name = req.url.slice(1);
  if (req.method === "POST") {
    if (!jobs.has(name)) return res.writeHead(404).end();
    const body = [];
    req.on("data", (c) => body.push(c)).on("end", () => {
      mkdirSync(dirname(out + name), { recursive: true });
      const file = name.startsWith("gallery-") ? root + "public/starters/" + name.slice(8) + ".webp" : out + name + ".webp";
      writeFileSync(file, Buffer.concat(body));
      res.end();
    });
  } else if (jobs.has(name)) {
    try { res.end(await pack(await jobs.get(name)())); } catch (error) { console.error(name, error); res.writeHead(500).end(); }
  } else if (name === "page.js") res.setHeader("content-type", "text/javascript").end(script);
  else if (name === "pictures.json") res.setHeader("content-type", "application/json").end(JSON.stringify([...jobs.keys()]));
  else res.setHeader("content-type", "text/html").end('<!doctype html><title>Option pictures</title><body style="background:#f7eef3;font:11px sans-serif"><script type="module" src="/page.js"></script>');
}).listen(5199, "127.0.0.1", () => console.log(`Open http://localhost:5199 to draw ${jobs.size} pictures`));
