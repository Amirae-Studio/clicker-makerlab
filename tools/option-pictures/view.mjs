import * as THREE from "three";

/** Turns the builder's Z-up model to face a camera that looks from `dir` (Y-up). */
export const facing = (dir) => new THREE.Matrix4().lookAt(new THREE.Vector3(...dir), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)).invert()
  .multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2));

/** What [positions] cover when seen from there. */
export function cover(box, dir, positions, from = -Infinity) {
  const m = facing(dir), v = new THREE.Vector3();
  for (let i = 0; i < positions.length; i += 3) if (positions[i + 1] >= from) box.expandByPoint(v.fromArray(positions, i).applyMatrix4(m));
  return box;
}
