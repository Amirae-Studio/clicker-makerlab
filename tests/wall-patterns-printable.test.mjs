import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import JSZip from "jszip";
import { JSDOM } from "jsdom";
import "tsx";

const { DOMParser, XMLSerializer } = new JSDOM("").window;
Object.assign(globalThis, { DOMParser, XMLSerializer });
const { buildShell, texture, TEXTURES } = await import("../lib/shell.ts");
const { MAX_ASPECT, MAX_OVERHANG, WALL_PATTERNS, easeAlong, outwardRoom } = await import("../lib/wallPatterns.ts");
const { area, circle, mainContour, offset, roundRect, sliceMesh, subtract } = await import("../lib/geom.ts");
const { shapePaths } = await import("../lib/shapes.ts");
const { makeSvg } = await import("../lib/vectorize.ts");
const { buildModel, artInMm } = await import("../lib/build.ts");
const { loadModels } = await import("../lib/models.ts");
const { parseCherryMx } = await import("../lib/cherryMx.ts");
const { checkFit } = await import("../lib/fitCheck.ts");
const { export3mf, exportStlZip } = await import("../lib/export3mf.ts");
const { DEFAULT_DESIGN, MAX_COVER_ROWS, migrateDesign, starterDesign } = await import("../lib/types.ts");

const ids = Object.keys(WALL_PATTERNS);
const params = { sides: 6, points: 5, pinch: 0.55, round: 0.4, stretch: 1, seed: 1 };
const H = 18, WALL = 2.2, SOFT = 0.8;
// A coin, a tile, tight inner corners, and a crease that closes to nothing.
const shapes = {
  round: circle(0, 0, 21, 128),
  square: roundRect(0, 0, 42, 42, 6),
  star: shapePaths("star", 42, params),
  heart: shapePaths("heart", 42, params),
  moon: shapePaths("moon", 42, params),
};
const shell = (outline, id, o = {}) => buildShell(outline, {
  height: H, wall: WALL, floor: 2, texture: id, depth: 0.8, period: WALL_PATTERNS[id]?.size ?? 4,
  twist: 1, soft: SOFT, softBottom: SOFT, band: 0, detail: 2, ...o,
});

/** Each edge must be shared by two faces that run along it in opposite directions. */
function closed(g, label) {
  const p = g.attributes.position.array, edges = new Map(), names = new Map();
  const vertex = (i) => {
    const key = `${Math.round(p[i] * 1000)},${Math.round(p[i + 1] * 1000)},${Math.round(p[i + 2] * 1000)}`;
    return names.get(key) ?? names.set(key, names.size).get(key);
  };
  for (let i = 0; i < p.length; i += 9) {
    const v = [vertex(i), vertex(i + 3), vertex(i + 6)];
    if (new Set(v).size < 3) continue;
    for (let k = 0; k < 3; k++) {
      const a = v[k], b = v[(k + 1) % 3], back = `${b}/${a}`, n = edges.get(back);
      if (n) { if (n === 1) edges.delete(back); else edges.set(back, n - 1); }
      else edges.set(`${a}/${b}`, (edges.get(`${a}/${b}`) ?? 0) + 1);
    }
  }
  assert.equal(edges.size, 0, `${label} has open edges`);
}

/** The patterned wall as rows of points. buildShell writes it first, two triangles per square. */
function wallRows(g) {
  const p = g.attributes.position.array, rows = [];
  const at = (i) => [p[i], p[i + 1], p[i + 2]];
  let n = 0;
  while (p[n * 18 + 2] === p[2]) n++;
  for (let z = -Infinity, k = 0; ; k++) {
    const row = Array.from({ length: n }, (_, i) => at((k * n + i) * 18));
    if (row.some((q) => q[2] !== row[0][2]) || row[0][2] <= z) break;
    rows.push(row);
    z = row[0][2];
    if (Math.abs(p[k * n * 18 + 8] - H) < 1e-4) break;
  }
  return rows;
}

test("the new patterns sit in the Wall list with the existing ones", () => {
  assert.equal(ids.length, 23);
  assert.deepEqual(TEXTURES.slice(0, 12).map((t) => t.id),
    ["smooth", "fluted", "scallop", "swirl", "rings", "knurl", "bubbles", "bricks", "quilt", "zigzag", "waves", "pleats"]);
  assert.deepEqual(TEXTURES.slice(12).map((t) => t.id), [...ids, "custom"]);
  assert.equal(new Set(TEXTURES.map((t) => t.label)).size, TEXTURES.length);
});

test("patterns stay in range, repeat across the seam and differ from each other", () => {
  const wall = { around: 23, rows: 5 }, seen = [];
  for (const id of ids) {
    const heights = [];
    for (let v = 0; v <= 5; v += 0.093) for (let u = 0; u < 23; u += 0.137) {
      const h = texture(id, u, v, 1, null, wall);
      assert.ok(h >= 0 && h <= 1, `${id} gives ${h} at ${u}, ${v}`);
      heights.push(h);
      if (u < 1) assert.ok(Math.abs(h - texture(id, u + 23, v, 1, null, wall)) < 1e-6, `${id} breaks at the seam (${u}, ${v})`);
    }
    assert.ok(Math.max(...heights) - Math.min(...heights) > 0.8, `${id} uses its full depth`);
    for (const [other, rest] of seen) {
      const gap = heights.reduce((sum, h, i) => sum + Math.abs(h - rest[i]), 0) / heights.length;
      assert.ok(gap > 0.1, `${id} looks like ${other}`);
    }
    seen.push([id, heights]);
  }
});

test("the last column of the wall flows into the first", () => {
  for (const id of ids) for (const [name, outline] of Object.entries({ round: shapes.round, square: shapes.square })) {
    const rows = wallRows(shell(outline, id).body), n = rows[0].length;
    const jump = (i) => Math.max(...rows.map((r) => Math.hypot(r[i][0] - r[(i + 1) % n][0], r[i][1] - r[(i + 1) % n][1])));
    const widest = Math.max(...Array.from({ length: n - 1 }, (_, i) => jump(i)));
    assert.ok(jump(n - 1) <= widest + 0.05, `${id} ${name}: ${jump(n - 1)} at the seam, ${widest} elsewhere`);
  }
});

for (const [name, outline] of Object.entries(shapes)) test(`patterned ${name} shells are closed, keep their wall and never cross themselves`, () => {
  const inner = offset([mainContour(outline)], -WALL);
  for (const id of ids) for (const o of [{}, { depth: 2, period: WALL_PATTERNS[id].size / 2 }, { depth: 2, band: 3 }, { soft: 1.5, softBottom: 5 }]) {
    const label = `${id} ${name} ${JSON.stringify(o)}`;
    const { body, band } = shell(outline, id, o);
    closed(body, label);
    if (band) closed(band, label + " band");
    let proud = 0;
    for (const row of wallRows(body).filter((_, k, all) => k % 9 === 0 || k === all.length - 1)) {
      const z = row[0][2];
      const ring = [row.map(([x, y]) => ({ X: Math.round(x * 1000), Y: Math.round(y * 1000) }))];
      // A ring that folds over itself loses or gains area once it is untangled.
      const flat = offset(ring, 0);
      assert.ok(Math.abs(area(flat) - area(ring)) < 0.02, `${label} folds at ${z}: ${area(ring)} -> ${area(flat)}`);
      const edge = Math.min(z, H - z), inset = edge < SOFT ? SOFT - Math.sqrt(SOFT ** 2 - (SOFT - edge) ** 2) : 0;
      if (o.soft && (z < 5 || H - z < o.soft)) continue; // checked with the default edges
      const keep = offset(inner, WALL - inset - 0.03);
      assert.ok(area(subtract(keep, ring)) < 0.02, `${label} is thinner than the plain wall at ${z}`);
      assert.ok(area(subtract(ring, offset([mainContour(outline)], (o.depth ?? 0.8) + 0.02))) < 0.02, `${label} is too deep at ${z}`);
      proud = Math.max(proud, area(ring) - area([mainContour(outline)]));
    }
    assert.ok(proud > 5, `${label} shows on the wall`);
    // The bore must stay clear all the way up.
    const hollow = sliceMesh(body, H / 2 + 0.0137).filter((p) => area([p]) < 0);
    assert.ok(Math.abs(area(hollow) + area(inner)) < 0.5, `${label} changes the bore`);
  }
});

test("undersides stay at 45 degrees or gentler, even at full depth", () => {
  for (const id of ids) for (const o of [{}, { depth: 2 }, { depth: 2, period: WALL_PATTERNS[id].size / 2 }, { depth: 2, detail: 4 }]) {
    const rows = wallRows(shell(shapes.round, id, o).body);
    let worst = 0;
    for (let k = 1; k < rows.length; k++) for (let i = 0; i < rows[k].length; i++) {
      const [x, y, z] = rows[k][i], [px, py, pz] = rows[k - 1][i];
      // The rounded edge at the bed keeps its own profile.
      if (pz < SOFT || z - pz < 0.05) continue;
      worst = Math.max(worst, (Math.hypot(x, y) - Math.hypot(px, py)) / (z - pz));
    }
    assert.ok(worst <= MAX_OVERHANG + 0.03, `${id} ${JSON.stringify(o)} leans out ${worst}`);
  }
});

test("small repeats limit the depth, so shapes stay stubby", () => {
  const { body } = shell(shapes.round, "waffle", { depth: 2, period: 2.5 });
  const reach = Math.max(...wallRows(body).flat().map(([x, y]) => Math.hypot(x, y))) - 21;
  assert.ok(reach > 0.5 && reach <= 2.5 * MAX_ASPECT + 0.01, `${reach}`);
});

test("tight creases leave less room for a pattern", () => {
  // Two facing walls 1 mm apart can each move out by half of that.
  const ring = [[0, 0], [10, 0], [10, 3], [0, 3], [0, 2], [5, 2], [9, 2], [9, 1], [5, 1], [0, 1]];
  const normals = ring.map(([, y]) => [0, y === 2 ? -1 : 1]);
  const room = outwardRoom(ring, normals, 5);
  assert.ok(Math.abs(room[5] - 0.5) < 1e-6 && Math.abs(room[8] - 0.5) < 1e-6);
  assert.equal(outwardRoom([[1, 0], [0, 1], [-1, 0], [0, -1]], [[1, 0], [0, 1], [-1, 0], [0, -1]], 5)[0], 5);
});

test("a pattern swells up gently beside a crease, across the seam too", () => {
  const ring = Array.from({ length: 40 }, (_, i) => [10 * Math.cos((i * Math.PI) / 20), 10 * Math.sin((i * Math.PI) / 20)]);
  const room = easeAlong(new Float32Array(40).fill(2).fill(0, 0, 1), ring);
  assert.equal(room[0], 0);
  assert.equal(room[20], 2);
  for (let i = 0; i < 40; i++) {
    const j = (i + 1) % 40, gap = Math.hypot(ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]);
    assert.ok(Math.abs(room[i] - room[j]) <= 0.35 * gap + 1e-5);
  }
  assert.ok(Math.abs(room[1] - room[39]) < 1e-5);
});

/* ---------- linings ---------- */
const disc = Object.assign((u, v) => (Math.hypot(u - 0.5, v - 0.5) < 0.4 ? 1 : 0), { aspect: 1 });
/** How far a point stands out from a 42 mm coin. */
const reach = ([x, y]) => Math.hypot(x, y) - 21;

test("a lining keeps to its edge and leaves the rest of the wall plain", () => {
  for (const { id } of TEXTURES.slice(1)) for (const at of ["top", "bottom"]) for (const scatter of id === "custom" ? [null, { amount: 1, spin: 180, sizeMix: 0.3, seed: 2 }] : [null]) {
    const label = `${id} ${at}${scatter ? " scattered" : ""}`;
    const { body } = shell(shapes.round, id, { lining: { at, rows: 1 }, tile: disc, scatter });
    closed(body, label);
    const rows = wallRows(body), up = WALL_PATTERNS[id]?.up ?? (id === "custom" ? 1 : 0.9);
    // The repeat is stretched a little to fit around the coin.
    const tall = (WALL_PATTERNS[id]?.size ?? 4) * up * 1.12 + SOFT + 0.5;
    const near = (z) => (at === "top" ? H - z : z) <= tall;
    assert.ok(Math.max(...rows.filter((r) => near(r[0][2])).flat().map(reach)) > 0.35, `${label} shows on its edge`);
    assert.ok(Math.max(...rows.filter((r) => !near(r[0][2])).flat().map(reach)) < 0.01, `${label} spills onto the plain wall`);
  }
});

test("more rows make a taller lining, up to the whole wall", () => {
  const covered = (rows) => {
    const zs = wallRows(shell(shapes.round, "honeycomb", { lining: { at: "bottom", rows } }).body).filter((r) => r.some((p) => reach(p) > 0.3)).map((r) => r[0][2]);
    return zs.at(-1) - zs[0];
  };
  assert.ok(covered(2) > covered(1) * 1.7);
  assert.equal(covered(40), covered(3), "rows that don't fit are left out");
  assert.ok(covered(40) < H);
});

for (const name of ["square", "star", "moon"]) test(`lined ${name} shells are closed and never cross themselves`, () => {
  const outline = shapes[name];
  for (const id of ids) for (const at of ["top", "bottom"]) for (const o of [{}, { depth: 2, soft: 1.5, softBottom: 5 }]) {
    const label = `${id} ${name} ${at} ${JSON.stringify(o)}`, { body } = shell(outline, id, { lining: { at, rows: 1 }, ...o });
    closed(body, label);
    for (const row of wallRows(body).filter((_, k) => k % 9 === 0)) {
      const ring = [row.map(([x, y]) => ({ X: Math.round(x * 1000), Y: Math.round(y * 1000) }))];
      assert.ok(Math.abs(area(offset(ring, 0)) - area(ring)) < 0.02, `${label} folds at ${row[0][2]}`);
    }
  }
});

test("the underside of a top lining stays at 45 degrees or gentler", () => {
  for (const { id } of TEXTURES.slice(1)) {
    if (id === "custom" || id === "bubbles" || id === "bricks") continue; // these have steep sides on a full wall too
    const rows = wallRows(shell(shapes.round, id, { depth: 1.4, lining: { at: "top", rows: 1 } }).body);
    let worst = 0;
    // Only the free edge: ribs and rings keep their own slopes higher up.
    const start = rows.findIndex((r) => r.some((p) => p[2] > SOFT && reach(p) > 0.01));
    for (let k = start; k < rows.length && rows[k][0][2] < rows[start][0][2] + 0.5; k++) for (let i = 0; i < rows[k].length; i++) {
      const dz = rows[k][i][2] - rows[k - 1][i][2];
      if (dz >= 0.05) worst = Math.max(worst, (reach(rows[k][i]) - reach(rows[k - 1][i])) / dz);
    }
    assert.ok(worst <= MAX_OVERHANG + 0.03, `${id} leans out ${worst}`);
  }
});

/* ---------- whole clickers ---------- */
const originalFetch = globalThis.fetch;
globalThis.fetch = async (file) => new Response(readFileSync("public" + file));
const models = await loadModels().finally(() => { globalThis.fetch = originalFetch; });
const mx = parseCherryMx(readFileSync("public/models/cherry_mx_reference_2020.obj", "utf8"));
const clover = await makeSvg(readFileSync("node_modules/twemoji-svg/dist/1f340.svg", "utf8"), "clover", "emoji");
const build = (design, art = null) => buildModel({
  design, art, artGeo: artInMm(art, design), fonts: new Map(), models, lockedOutline: null, tile: null,
});
const patterned = (id, base = DEFAULT_DESIGN) => {
  const d = structuredClone(base);
  Object.assign(d.shell, { texture: id, period: WALL_PATTERNS[id].size, depth: 1.2 });
  d.fit.mxClearance = true;
  return d;
};

test("patterned clickers pass the fit check on round, picture and starter shapes", () => {
  for (const id of ids) {
    const coin = patterned(id);
    coin.shape.id = "circle";
    coin.charm.on = true;
    coin.under.text = "";
    for (const [name, d, art] of [["coin", coin, null], ["clover", patterned(id), clover], ["ghost", patterned(id, starterDesign("ghost")), null]]) {
      const m = build(d, art);
      assert.deepEqual(m.warnings, [], `${id} ${name}`);
      assert.deepEqual(checkFit(m, mx), [], `${id} ${name}`);
      closed(m.parts.find((p) => p.key === "shell").geo, `${id} ${name}`);
      if (d.charm.on) assert.ok(m.parts.some((p) => p.key === "charm"), `${id} ${name} keeps its loop`);
    }
  }
});

test("lined clickers pass the fit check, with and without a loop", () => {
  for (const id of ids) for (const cover of ["top", "bottom"]) {
    const coin = patterned(id), ghost = patterned(id, starterDesign("ghost"));
    coin.shape.id = "circle";
    coin.charm.on = true;
    for (const [name, d] of [["coin", coin], ["ghost", ghost]]) {
      Object.assign(d.shell, { cover, coverRows: 1 });
      const m = build(d);
      assert.deepEqual(m.warnings, [], `${id} ${cover} ${name}`);
      assert.deepEqual(checkFit(m, mx), [], `${id} ${cover} ${name}`);
      closed(m.parts.find((p) => p.key === "shell").geo, `${id} ${cover} ${name}`);
    }
  }
});

test("patterned shells export to 3MF and STL as closed meshes", async () => {
  for (const id of ids) {
    const m = build(patterned(id), clover);
    const file = await JSZip.loadAsync(await (await export3mf(m.parts, 256, 256, "Test")).arrayBuffer());
    const xml = (await Promise.all(Object.keys(file.files).filter((f) => /objects\/.*\.model$/i.test(f)).map((f) => file.file(f).async("string")))).join("");
    let meshes = 0;
    for (const [mesh] of xml.matchAll(/<mesh>.*?<\/mesh>/gs)) {
      const edges = new Set();
      let faces = 0;
      for (const [, a, b, c] of mesh.matchAll(/v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)) {
        faces++;
        for (const [p, q] of [[a, b], [b, c], [c, a]]) if (!edges.delete(`${q}/${p}`)) edges.add(`${p}/${q}`);
      }
      if (faces < 20000) continue; // the patterned shell is by far the biggest mesh
      assert.equal(edges.size, 0, `${id} 3MF shell is closed`);
      meshes++;
    }
    assert.ok(meshes >= 1, `${id} has a shell in the 3MF`);
    const stl = await JSZip.loadAsync(await (await exportStlZip(m.parts)).arrayBuffer());
    const sizes = await Promise.all(Object.values(stl.files).map(async (f) => (await f.async("uint8array")).length));
    assert.ok(sizes.some((n) => n > 84 + 20000 * 50), `${id} has a shell in the STL`);
  }
});

test("saved projects keep their pattern", () => {
  for (const id of ids) assert.equal(migrateDesign(JSON.parse(JSON.stringify(patterned(id)))).shell.texture, id);
  const lined = patterned("vine");
  Object.assign(lined.shell, { cover: "top", coverRows: 3 });
  assert.deepEqual(migrateDesign(JSON.parse(JSON.stringify(lined))).shell, lined.shell);
  // Projects from before linings cover the whole wall, and odd values are put right.
  delete lined.shell.cover; delete lined.shell.coverRows;
  const { cover, coverRows } = migrateDesign(lined).shell;
  assert.deepEqual([cover, coverRows], ["full", 1]);
  const odd = migrateDesign({ shell: { ...DEFAULT_DESIGN.shell, cover: "side", coverRows: 99 } }).shell;
  assert.deepEqual([odd.cover, odd.coverRows], ["full", MAX_COVER_ROWS]);
  const old = structuredClone(DEFAULT_DESIGN);
  Object.assign(old.shell, { texture: "bubbles", period: 4 });
  assert.deepEqual(migrateDesign(JSON.parse(JSON.stringify(old))).shell, old.shell);
});
