import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "tsx";

const THREE = await import("three");
const { HAND_LENGTH, SINK, fadeWrist, handUnder } = await import("../lib/hand.ts");

/** Read the baked file directly, so any transform left on the node fails. */
function readHand() {
  const file = readFileSync("public/models/hand.glb");
  const size = file.readUInt32LE(12);
  const json = JSON.parse(file.subarray(20, 20 + size));
  const read = (id, Type) => {
    const a = json.accessors[id], view = json.bufferViews[a.bufferView];
    const start = 28 + size + (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const count = a.count * { SCALAR: 1, VEC3: 3 }[a.type];
    return new Type(new Uint8Array(file.subarray(start, start + count * Type.BYTES_PER_ELEMENT)).buffer);
  };
  const { attributes, indices } = json.meshes[0].primitives[0];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(read(attributes.POSITION, Float32Array), 3));
  g.setIndex(new THREE.BufferAttribute(read(indices, json.accessors[indices].componentType === 5123 ? Uint16Array : Uint32Array), 1));
  assert.ok(!json.nodes.some(n => n.matrix || n.scale || n.rotation || n.translation), "the mesh is baked in millimetres");
  return g;
}
const hand = readHand();
const block = (w, d, h, x = 0, y = 0) => ({ stage: "shell", geo: new THREE.BoxGeometry(w, d, h).translate(x, y, h / 2) });
/** skin height over the clicker's underside (z = 0), measured by casting rays */
function highestSkin(at, w, d) {
  const mesh = new THREE.Mesh(hand, new THREE.MeshBasicMaterial());
  mesh.position.set(...at);
  mesh.updateMatrixWorld();
  let top = -Infinity;
  for (let x = -w / 2; x <= w / 2; x += 2) for (let y = -d / 2; y <= d / 2; y += 2) {
    const hit = new THREE.Raycaster(new THREE.Vector3(at[0] + x, at[1] + y, 200), new THREE.Vector3(0, 0, -1)).intersectObject(mesh)[0];
    if (hit) top = Math.max(top, hit.point.z);
  }
  return top;
}

test("the hand is life size, palm up", () => {
  hand.computeBoundingBox();
  const { min, max } = hand.boundingBox;
  assert.equal(HAND_LENGTH, 180);
  // fingertips to the middle of the palm, and thumb to little finger
  assert.ok(max.y > 115 && max.y < 130, "reach " + max.y);
  assert.ok(max.x - min.x > 145 && max.x - min.x < 175, "span " + (max.x - min.x));
});

test("clickers of any size and position rest on the skin", () => {
  for (const [w, d, x, y] of [[24, 24, 0, 0], [42, 42, 12, -7], [70, 60, 0, 0]]) {
    const at = handUnder(hand, [block(w, d, 20, x, y)]);
    assert.ok(Math.abs(at[0] - x) < .001 && Math.abs(at[1] - y) < .001);
    const top = highestSkin(at, w, d);
    assert.ok(Math.abs(top - SINK) < .6, `${w}×${d}: skin at ${top}`);
  }
});

test("only the shell decides where the hand goes", () => {
  const shell = block(40, 40, 20);
  const lid = { stage: "lid", geo: new THREE.BoxGeometry(60, 60, 5).translate(30, 0, -20) };
  assert.deepEqual(handUnder(hand, [shell, lid]), handUnder(hand, [shell]));
  assert.deepEqual(handUnder(hand, []), [0, 0, 0]);
});

test("the wrist fades out while the hand keeps an even tint", () => {
  const g = fadeWrist(hand.clone());
  const { position, color } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) > -44) assert.equal(color.getW(i), 1);
    if (position.getY(i) < -123) assert.equal(color.getW(i), 0);
  }
});
