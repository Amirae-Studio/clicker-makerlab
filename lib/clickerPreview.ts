import * as THREE from "three";
import type { Model } from "./build";
import { starterDirection } from "./starters";
import type { Design } from "./types";
import { webglContext } from "./webgl";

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
      color: part.color, side: THREE.DoubleSide, roughness: part.key === "sculpt-face" ? .27 : .5,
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

// MakerLab requires a cover even when the browser has blocked WebGL. Draw
// upward-facing triangles from the actual parts in bottom-to-top order.
function flatCover(model: Model, scale: number, type: string) {
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn’t draw the clicker preview.");
  const box = new THREE.Box3();
  const parts = model.parts.filter(p => p.print && p.stage !== "support");
  for (const { geo } of parts) {
    if (!geo.boundingBox) geo.computeBoundingBox();
    box.union(geo.boundingBox!);
  }
  const centre = box.getCenter(new THREE.Vector3());
  const span = box.getSize(new THREE.Vector3());
  const ratio = .9 * Math.min(canvas.width / span.x, canvas.height / span.y);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(ratio, -ratio);
  ctx.translate(-centre.x, -centre.y);
  for (const { geo, color } of parts.sort((a, b) => a.geo.boundingBox!.max.z - b.geo.boundingBox!.max.z)) {
    const p = geo.attributes.position;
    ctx.beginPath();
    for (let i = 0; i < (geo.index?.count ?? p.count); i += 3) {
      const a = geo.index?.getX(i) ?? i, b = geo.index?.getX(i+1) ?? i+1, c = geo.index?.getX(i+2) ?? i+2;
      const x = p.getX(a), y = p.getY(a);
      if ((p.getX(b) - x) * (p.getY(c) - y) <= (p.getY(b) - y) * (p.getX(c) - x)) continue;
      ctx.moveTo(x, y);
      ctx.lineTo(p.getX(b), p.getY(b));
      ctx.lineTo(p.getX(c), p.getY(c));
      ctx.closePath();
    }
    ctx.fillStyle = color;
    ctx.fill();
  }
  return canvas.toDataURL(type, .94);
}

/** One offscreen canvas for the whole gallery. Only the resulting image goes in the JSON. */
export function createPreviewRenderer(scale = 1, type = "image/webp") {
  const canvas = document.createElement("canvas");
  const context = webglContext(canvas);
  const flat = (model: Model) => flatCover(model, scale, type);
  if (!context) return { render: flat, dispose() {} };
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true });
  renderer.setSize(width * scale, height * scale, false);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  return {
    render(model: Model, design: Design) {
      if (context.isContextLost()) return flat(model);
      const { scene, view, dispose } = previewScene(model, design);
      try {
        renderer.render(scene, view);
        if (context.isContextLost()) return flat(model);
        return renderer.domElement.toDataURL(type, .94);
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

/** One small picture, for the list of saved clickers. */
export function renderThumbnail(model: Model, design: Design) {
  const renderer = createPreviewRenderer();
  try { return renderer.render(model, design); } finally { renderer.dispose(); }
}

/** A larger PNG of the assembled clicker, for MakerLab's export window. */
export function renderCover(model: Model, design: Design) {
  const renderer = createPreviewRenderer(1024 / width, "image/png");
  try { return renderer.render(model, design); } finally { renderer.dispose(); }
}
