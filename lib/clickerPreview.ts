import * as THREE from "three";
import type { Model } from "./build";
import { starterDirection } from "./starters";
import type { Design } from "./types";

const width = 384, height = 320;

/** Render the assembled parts independently of the editor camera, cutaway, and animation. */
export function previewScene(model: Model, design: Design) {
  const scene = new THREE.Scene();
  const parts = new THREE.Group();
  const direction = design.starter ? new THREE.Vector3(...starterDirection(design.starter)) : new THREE.Vector3(-.36, 1.25, 1);
  // Rotate from the builder's Z-up coordinates into camera space before fitting.
  parts.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(direction, scene.position, scene.up)).invert();
  parts.rotateX(-Math.PI / 2);
  const materials: THREE.MeshStandardMaterial[] = [];
  for (const part of model.parts) {
    if (part.stage === "support" || part.stage === "switch") continue;
    const glow = design.starter === "ghost" && design.sculpt.glow &&
      ["lid", "sculpt-crown", "sculpt-hem", "sculpt-arms"].includes(part.key);
    const material = new THREE.MeshStandardMaterial({
      color: part.look ?? part.color, side: THREE.DoubleSide, roughness: part.key === "sculpt-face" ? .27 : .5,
      emissive: "#66ffad", emissiveIntensity: glow ? .72 : 0,
    });
    materials.push(material);
    const mesh = new THREE.Mesh(part.geo, material);
    mesh.castShadow = mesh.receiveShadow = true;
    parts.add(mesh);
  }

  // Fit the actual projected vertices, including asymmetric keychains and tall toppers.
  const bounds = new THREE.Box3().setFromObject(parts, true);
  const size = bounds.getSize(new THREE.Vector3());
  const distance = size.length();
  if (!distance || !Number.isFinite(distance)) throw new Error("Empty preview");
  parts.position.copy(bounds.getCenter(new THREE.Vector3())).negate();
  const h = Math.max(size.y, size.x * height / width) * .55;
  const w = h * width / height;
  const view = new THREE.OrthographicCamera(-w, w, h, -h, .01, distance * 3);
  view.position.z = distance * 2;

  const key = new THREE.DirectionalLight(0xfff8ee, 2.4);
  key.position.set(-.5, 1, .85).normalize().multiplyScalar(distance);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  const span = distance * .55;
  key.shadow.camera = new THREE.OrthographicCamera(-span, span, span, -span, .01, distance * 2);
  key.shadow.normalBias = distance * .002;
  const rim = new THREE.DirectionalLight(0xfff5ff, 1.5);
  rim.position.set(1, .5, -.7);
  // A low, oblique reflection makes raised patterns legible on dark shells.
  const fill = new THREE.DirectionalLight(0xe6efff, .85);
  fill.position.set(-.85, -1, .16);
  scene.add(parts, key, rim, fill, new THREE.HemisphereLight(0xffffff, 0xe8dbe3, 1.45));

  return { scene, view, dispose() {
    // The editor owns the geometry, so only release thumbnail-specific resources.
    materials.forEach(m => m.dispose());
    key.shadow.dispose();
  } };
}

/** One offscreen canvas for the whole gallery. Only the resulting image goes in the JSON. */
export function createPreviewRenderer() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  return {
    render(model: Model, design: Design) {
      const { scene, view, dispose } = previewScene(model, design);
      try {
        renderer.render(scene, view);
        return renderer.domElement.toDataURL("image/webp", .94);
      } finally {
        dispose();
      }
    },
    dispose() {
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
