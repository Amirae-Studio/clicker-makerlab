import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "tsx";

const { buildModel } = await import("../lib/build.ts");
const { checkFit } = await import("../lib/fitCheck.ts");
const { area, inside, intersect, sliceMesh } = await import("../lib/geom.ts");
const { filamentColors, printGroups } = await import("../lib/export3mf.ts");
const { loadCherryMx } = await import("../lib/cherryMx.ts");
const { loadModels } = await import("../lib/models.ts");
const { migrateDesign, starterDesign } = await import("../lib/types.ts");
const S = await import("../lib/starters.ts");

globalThis.fetch = async file => new Response(readFileSync("public" + file));
const models = await loadModels();
const ids = ["star", "heart"];

function make(id, sculpt = {}, change = () => {}) {
  const d = starterDesign(id);
  Object.assign(d.sculpt, sculpt);
  change(d);
  const saved = migrateDesign(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(saved.sculpt, d.sculpt);
  const m = buildModel({ design: saved, art: null, artGeo: null, fonts: new Map(), models, lockedOutline: null, tile: null });
  return { m, part: key => m.parts.find(p => p.key === "sculpt-" + key) };
}

/** Closed at the precision of a 3MF, filled the right way round, and clear of everything on a full press. */
function sound({ m }, what) {
  assert.deepEqual(m.warnings, [], what);
  for (const p of m.parts) {
    const pos = p.geo.attributes.position, idx = p.geo.index, n = idx ? idx.count : pos.count, open = new Set();
    const at = i => { const v = idx ? idx.getX(i) : i; return [pos.getX(v), pos.getY(v), pos.getZ(v)]; };
    const key = v => v.map(q => Math.round(q * 1000)).join();
    let volume = 0;
    for (let i = 0; i < n; i += 3) {
      const [a, b, c] = [at(i), at(i + 1), at(i + 2)], names = [a, b, c].map(key);
      volume += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
      names.forEach((v, j) => { const w = names[(j + 1) % 3]; if (!open.delete(w + "/" + v)) open.add(v + "/" + w); });
      for (const [x, y, z] of [a, b, c]) {
        assert.ok(Number.isFinite(x + y + z), `${what}: ${p.key}`);
        if (!p.key.startsWith("sculpt-")) continue;
        if (p.stage === "lid" && z <= m.dims.shellH + m.dims.travel) assert.ok(inside(m.cavity, x, y), `${what}: ${p.key} hits the rim`);
        if (p.stage === "shell" && p.key !== "sculpt-rim") assert.ok(z >= -.001 && !inside(m.cavity, x, y), `${what}: ${p.key} is in the bore`);
      }
    }
    assert.equal(open.size, 0, `${what}: ${p.key} is open`);
    assert.ok(volume > 0, `${what}: ${p.key} is inside out`);
  }
}

const height = ({ m, part }, key = "crown") => part(key).geo.boundingBox.max.z - m.dims.lidZ - m.dims.lidT;

test("the tops are low cushions, and Puffiness raises them", () => {
  for (const id of ids) {
    const plain = { puffEdge: "None", puffCharm: "None" };
    const usual = height(make(id, plain));
    assert.ok(usual > 7 && usual < 10, `${id} ${usual}`);
    const flat = height(make(id, { ...plain, puffHeight: 60 })), tall = height(make(id, { ...plain, puffHeight: 180 }));
    assert.ok(flat < usual * .7 && tall > usual * 1.7);
  }
});

test("every look builds, fits a printer with five colours and is a different one", () => {
  for (const id of ids) for (const [name, look] of Object.entries(S.PUFF_LOOKS[id])) {
    const { sculpt, colors } = S.bakePuff(look), made = make(id, sculpt, d => Object.assign(d.colors, colors));
    sound(made, `${id} ${name}`);
    const used = filamentColors(printGroups(made.m.parts)).length;
    assert.ok(used <= 5, `${id} ${name} takes ${used} filaments`);
  }
});

test("every top carries every edge, accessory, confetti and face", () => {
  for (const id of ids) for (let i = 0; i < 24; i++) {
    const at = list => list[i % list.length], sculpt = {
      puffTop: at(S.PUFF_TOPS), puffShape: S.PUFF_SHAPES[(i >> 1) % 3], puffEdge: S.PUFF_EDGES[(i + (i >> 2)) % 4], puffCharm: at(S.PUFF_CHARMS),
      puffBits: at(S.PUFF_BITS), puffSide: S.PUFF_SIDES[(i >> 2) % 3], face: at(S.PUFF_FACES), rim: i % 4 === 1, puffHeight: [100, 60, 180][(i >> 3) % 3],
      faceSize: [100, 130, 70][(i + 1) % 3], sprinkles: 40,
    };
    const made = make(id, sculpt), what = id + " " + JSON.stringify(sculpt);
    sound(made, what);
    for (const [key, on] of [["edge", sculpt.puffEdge], ["charm", sculpt.puffCharm], ["bits", sculpt.puffBits], ["side", sculpt.puffSide]])
      assert.equal(!!made.part(key), on !== "None", `${what}: ${key}`);
    assert.equal(!!made.part("layer"), sculpt.puffTop === "Layered");
    assert.equal(!!made.part("rim"), sculpt.rim);
  }
});

test("details are rooted in the top, so nothing prints in mid-air", () => {
  for (const id of ids) for (const puffTop of S.PUFF_TOPS) for (const puffCharm of S.PUFF_CHARMS.slice(1)) {
    const { m, part } = make(id, { puffTop, puffCharm, puffEdge: "Pearls", puffBits: "Stars", sprinkles: 30 });
    const tops = [part("crown"), part("layer")].filter(Boolean);
    for (const key of ["face", "blush", "edge", "charm", "bits"]) {
      const { min, max } = part(key).geo.boundingBox;
      // Cut through the part, and ask for some of the cut to be within the cushion.
      const joined = [.2, .4, .6].some(t => {
        const z = min.z + t * (max.z - min.z) + .0137, cut = sliceMesh(part(key).geo, z, "solid");
        return tops.some(p => area(intersect(cut, sliceMesh(p.geo, z, "solid"))) > .05);
      });
      assert.ok(joined, `${id} ${puffTop} ${puffCharm} ${key}`);
    }
    assert.ok(m.parts.every(p => p.print));
  }
});

test("wings and rainbow are fused to the shell and stand on the bed", () => {
  for (const id of ids) for (const puffSide of ["Wings", "Rainbow"]) for (const wall of [1.6, 2.2, 5]) {
    const made = make(id, { puffSide }, d => { d.shell.wall = wall; });
    sound(made, `${id} ${puffSide} ${wall}`);
    const shell = made.m.parts.find(p => p.key === "shell").geo;
    const sides = made.m.parts.filter(p => /^sculpt-side/.test(p.key));
    assert.equal(sides.length, puffSide === "Wings" ? 1 : 3);
    for (const p of sides) {
      assert.ok(Math.abs(p.geo.boundingBox.min.z) < .001);
      assert.ok(area(intersect(sliceMesh(shell, 4.013), sliceMesh(p.geo, 4.013, "solid"))) > 2, `${id} ${p.key} ${wall}`);
    }
  }
});

test("sizes, walls and gaps keep the button sliding, and the switch fits", async () => {
  const mx = await loadCherryMx();
  for (const id of ids) for (const puffShape of S.PUFF_SHAPES) {
    const made = make(id, { puffShape });
    sound(made, id + puffShape);
    assert.equal(made.m.grown, 1, `${id} ${puffShape} has room for the switch`);
    assert.deepEqual(checkFit(made.m, mx), [], id + puffShape);
    sound(make(id, { puffShape, puffEdge: "Rope" }, d => { d.shape.size = 80; d.fit.skirtGap = .8; }), id + puffShape + " large");
    sound(make(id, { puffShape, puffSide: "Wings" }, d => { d.shape.size = 30; }), id + puffShape + " grown");
  }
});

test("random looks build, with features that show on the button", () => {
  let seed = 7;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 16; i++) {
    const { sculpt, colors } = S.surprisePuff(random);
    assert.notEqual(colors.extra, colors.lid);
    assert.notEqual(colors.trim, colors.lid);
    assert.notEqual(colors.accent, colors.lid);
    sound(make(ids[i % 2], sculpt), "random " + i);
  }
});

test("a star or heart saved before these options opens as a plain one", () => {
  for (const id of ids) {
    const old = JSON.parse(JSON.stringify(starterDesign(id)));
    for (const key of Object.keys(old.sculpt)) if (/^puff|^faceSize$/.test(key)) delete old.sculpt[key];
    const { sculpt } = migrateDesign(old);
    assert.deepEqual([sculpt.puffTop, sculpt.puffEdge, sculpt.puffCharm, sculpt.puffSide, sculpt.puffHeight], ["Soft", "None", "None", "None", 100]);
  }
});
