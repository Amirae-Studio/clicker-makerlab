import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "tsx";

const { parseCherryMx, switchMount, MX_STROKE } = await import("../lib/cherryMx.ts");
const { bounds, sliceMesh } = await import("../lib/geom.ts");
const source = readFileSync("public/models/cherry_mx_reference_2020.obj", "utf8");
const mx = parseCherryMx(source);
const close = (value, expected) => assert.ok(Math.abs(value - expected) < .001, value + " vs " + expected);

test("Cherry MX preserves every source face and scales the OBJ to the mounting plate", () => {
  let triangles = 0;
  for (const g of Object.values(mx)) {
    const { position, normal } = g.attributes;
    assert.equal(position.count, normal.count);
    assert.ok(position.array.every(Number.isFinite));
    triangles += position.count / 3;
    g.computeBoundingBox();
  }
  assert.equal(triangles, (source.match(/^f /gm) ?? []).length);
  assert.equal(mx.pins.attributes.position.count, 60);
  close(mx.lower.boundingBox.min.z, -7.839);
  close(mx.pins.boundingBox.min.z, -7.628);
  close(mx.lower.boundingBox.max.z, 0);
  close(mx.upper.boundingBox.max.z, mx.stem.boundingBox.min.z);
  close(mx.stem.boundingBox.max.z, 10.214);
  const cross = bounds(sliceMesh(mx.stem, 8));
  close(cross.cx, 0);
  close(cross.cy, 0);
  close(cross.w, 4);
  close(cross.h, 4);
});

test("the stem follows press travel while the housing keeps its plate alignment", () => {
  const base = { mech: [3, -5], mechAngle: 30, dims: { plateZ: 8.6, dome: false } };
  const mount = switchMount(base);
  assert.deepEqual(mount.position, [3, -5, 8.6]);
  close(mount.rotation, -Math.PI / 3);
  const dome = switchMount({ ...base, dims: { plateZ: 12, dome: true } });
  close(dome.rotation, Math.PI / 6);
  close(dome.position[2], 12);
  const moving = mx.stem.clone().translate(...mount.position);
  const body = mx.upper.clone().translate(...mount.position);
  body.computeBoundingBox();
  moving.computeBoundingBox();
  close(moving.boundingBox.max.z, 18.814);
  moving.translate(0, 0, -MX_STROKE);
  close(moving.boundingBox.max.z, 14.814);
  close(body.boundingBox.max.z, 14.643);
});
