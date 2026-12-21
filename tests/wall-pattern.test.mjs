import assert from "node:assert/strict";
import test from "node:test";
import "tsx";

const { buildShell, scatterSampler, meshStep } = await import("../lib/shell.ts");
const { roundRect } = await import("../lib/geom.ts");

// A skull-ish test tile: a disc in the middle of a 1:1 tile.
const disc = Object.assign((u, v) => (Math.hypot(u - 0.5, v - 0.5) < 0.3 ? 1 : 0), { aspect: 1 });
const outline = roundRect(0, 0, 42, 42, 10);
const opts = (o = {}) => ({ height: 18, wall: 2.2, floor: 2, texture: "custom", depth: 0.8, period: 6, twist: 1, soft: 0.8, band: 0, tile: disc, rows: 0, ...o });
const tris = (g) => g.attributes.position.count / 3;

test("more detail meshes the wall finer, so a small tile keeps its shape", () => {
  const low = buildShell(outline, opts({ detail: 1 })).body, high = buildShell(outline, opts({ detail: 5 })).body;
  assert.ok(tris(high) > tris(low) * 8, `${tris(low)} -> ${tris(high)}`);
  assert.ok(tris(high) < 9e5, "stays within the triangle budget");
  // smaller tiles get a finer mesh at the same detail
  assert.ok(meshStep(3, 4) < meshStep(3, 12));
  assert.equal(meshStep(5, 2), 0.07);
});

test("scattered tiles land at random spots, follow the seed and respect the amount", () => {
  const sample = (o) => {
    const f = scatterSampler(130, 18, 6, disc, { amount: 0.5, spin: 180, sizeMix: 0.3, seed: 1, ...o });
    let on = 0, n = 0;
    for (let s = 0; s < 130; s += 0.25) for (let z = 0; z < 18; z += 0.25) { on += f(s, z) > 0.5 ? 1 : 0; n++; }
    return on / n;
  };
  const a = sample({}), again = sample({}), other = sample({ seed: 7 }), more = sample({ amount: 1.2 });
  assert.equal(a, again, "same seed, same layout");
  assert.notEqual(a, other, "a new seed moves them");
  assert.ok(a > 0.05 && a < 0.25, `coverage ${a}`);
  assert.ok(more > a * 1.6, `more amount covers more (${a} -> ${more})`);
  // the wall wraps round: a stamp across the seam shows on both sides
  const f = scatterSampler(20, 18, 6, disc, { amount: 1.5, spin: 0, sizeMix: 0, seed: 3 });
  for (let z = 0; z < 18; z += 0.2) assert.equal(f(0.001, z) > 0.5, f(19.999, z) > 0.5);
});

test("a scattered shell builds", () => {
  const sh = buildShell(outline, opts({ scatter: { amount: 0.6, spin: 90, sizeMix: 0.4, seed: 2 } }));
  assert.ok(sh && tris(sh.body) > 1000);
});

test("lined-up tiles can have a gap and a staggered offset", () => {
  // a full tile (everything raised) shows the gap as flat wall
  const full = Object.assign(() => 1, { aspect: 1 });
  const wall = (grid) => {
    const g = buildShell(outline, opts({ tile: full, period: 6, grid, detail: 3 })).body;
    const p = g.attributes.position.array;
    let raised = 0, n = 0;
    // outer-wall points at mid height: how many stand out from the plain wall
    for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 2] - 9) < 0.15) {
      // distance outside the 42 mm rounded square (10 mm corners)
      const qx = Math.max(Math.abs(p[i]) - 11, 0), qy = Math.max(Math.abs(p[i + 1]) - 11, 0), r = Math.hypot(qx, qy) - 10;
      if (r > -0.5) { n++; if (r > 0.4) raised++; }
    }
    return raised / n;
  };
  const none = wall({ gap: 0, offset: 0, shift: "cols" }), gapped = wall({ gap: 3, offset: 0, shift: "cols" });
  assert.ok(none > 0.9, `no gap covers the wall (${none})`);
  assert.ok(gapped < none - 0.15, `a gap leaves plain wall (${none} -> ${gapped})`);
  // offset builds and changes the layout
  const a = buildShell(outline, opts({ grid: { gap: 1, offset: 0, shift: "cols" } })).body.attributes.position.array;
  const b = buildShell(outline, opts({ grid: { gap: 1, offset: 0.5, shift: "cols" } })).body.attributes.position.array;
  const c = buildShell(outline, opts({ grid: { gap: 1, offset: 0.5, shift: "rows" } })).body.attributes.position.array;
  const diff = (x, y) => x.length !== y.length || x.some((v, i) => Math.abs(v - y[i]) > 1e-4);
  assert.ok(diff(a, b) && diff(a, c) && diff(b, c));
});
