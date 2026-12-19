// Run with node --test tests/artwork-relief.test.mjs (Node 22.18+).
import assert from "node:assert/strict";
import test from "node:test";
import { area, circle, edgeDist, extrude, extrudeArtwork, inside, mergeSimple, subtract } from "../lib/geom.ts";

test("a rounded shadow stays inside its crescent as the tips narrow", () => {
  // The exposed part of one colour partly covered by another, like the kiss emoji.
  const shadow = subtract(circle(0, 0, 5, 64), circle(1, 0, 5, 64));
  for (const bevel of [0.1, 0.29, 0.5]) {
    const mesh = extrudeArtwork(shadow, 1.5, 0, bevel);
    const pos = mesh.getAttribute("position");
    let projected = 0;
    for (let i = 0; i < pos.count; i += 3) {
      const [a, b, c] = [i, i + 1, i + 2].map(j => [pos.getX(j), pos.getY(j)]);
      const x = (a[0] + b[0] + c[0]) / 3, y = (a[1] + b[1] + c[1]) / 3;
      assert.ok(inside(shadow, x, y) || edgeDist(shadow, x, y) <= 0.001, "triangle crossed the colour boundary");
      const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      projected += Math.max(0, cross) / 2;
    }
    assert.ok(Math.abs(projected - area(shadow)) < 0.001, "the top should cover the footprint once");
    mesh.dispose();
  }
});

test("the Puffy bevel follows a smooth quarter circle, including after joining the lid", () => {
  const disc = circle(0, 0, 8, 128);
  const art = extrudeArtwork(disc, 1.2, 0, 0.54);
  const lid = extrude(disc, 3, 0, 0.6);
  const joined = mergeSimple([lid, extrude(circle(0, 0, 2), 1, -1)]);
  for (const [mesh, top, radius] of [[art, 1.2, 0.54], [joined, 3, 0.6]]) {
    const { position, normal } = mesh.attributes;
    const heights = new Set();
    for (let i = 0; i < position.count; i++) {
      const z = position.getZ(i);
      if (z < top - radius - 1e-5) continue;
      heights.add(z);
      const x = position.getX(i), y = position.getY(i);
      const r = Math.hypot(x, y);
      const nz = (z - top + radius) / radius;
      const radial = Math.sqrt(Math.max(0, 1 - nz * nz));
      assert.ok(Math.abs(r - (8 - radius + radial * radius)) < 0.003);
      assert.ok(Math.abs(normal.getZ(i) - nz) < 1e-5);
      assert.ok(Math.hypot(normal.getX(i) - radial * x / r, normal.getY(i) - radial * y / r) < 0.01);
    }
    assert.ok(heights.size >= 11, "expected at least ten rounded segments");
  }
});
