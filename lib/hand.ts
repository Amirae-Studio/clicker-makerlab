import * as THREE from "three";
import { asset } from "./assets";
import type { Model } from "./build";

/** Wrist crease to middle fingertip, the size the model is baked at (tools/blender/hand.py). */
export const HAND_LENGTH = 180;
export const HAND_CREDIT = {
  author: "iGauravRajput",
  source: "https://sketchfab.com/3d-models/human-left-hand-3d-model-free-429c60007456450c82df9b3481a79b93",
  license: "https://creativecommons.org/licenses/by/4.0/",
};
/** the forearm fades out between these two heights along Y instead of ending in an open cut */
const FADE = [-118, -45];
/** what the camera frames: palm and fingers, letting the wrist run out of view */
export const HAND_FRAME = new THREE.Box3(new THREE.Vector3(-92, -50, -20), new THREE.Vector3(67, 123, 28));
/** how far the clicker sinks into soft skin */
export const SINK = 2;

/** opacity facing the camera and at the outline (GLSL floats) */
const GHOST = { face: "0.11", rim: "0.75", power: "1.9" };

/** Fade the forearm through the vertex colours' alpha. */
export function fadeWrist(g: THREE.BufferGeometry) {
  const { position } = g.attributes;
  const colors = new Float32Array(position.count * 4).fill(1);
  for (let i = 0; i < position.count; i++) colors[i * 4 + 3] = THREE.MathUtils.smoothstep(position.getY(i), FADE[0], FADE[1]);
  return g.setAttribute("color", new THREE.BufferAttribute(colors, 4));
}

/** A hand that is only hinted at: nearly clear face on, gathering colour where the surface turns away. */
export function ghostShader(shader: { fragmentShader: string }) {
  shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
    float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
    diffuseColor.a *= mix(${GHOST.face}, ${GHOST.rim}, pow(rim, ${GHOST.power}));
    #include <opaque_fragment>`);
}

let pending: Promise<THREE.BufferGeometry> | undefined;
export function loadHand() {
  // only fetched the first time the hand is shown
  pending ??= import("three/examples/jsm/loaders/GLTFLoader.js").then(({ GLTFLoader }) => new GLTFLoader().loadAsync(asset("/models/hand.glb"))).then(({ scene }) => {
    let mesh: THREE.Mesh | undefined;
    scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) mesh ??= o as THREE.Mesh; });
    if (!mesh) throw new Error("Missing hand model");
    return fadeWrist(mesh.geometry);
  }).catch((error) => {
    pending = undefined;
    throw error;
  });
  return pending;
}

/* ---------------- resting the clicker on the palm ---------------- */

const CELL = 1.5;
type Grid = { x: number; y: number; w: number; h: number; z: Float32Array };

/** Height map: the highest (side 1) or lowest (side -1) surface over every cell of the grid. */
function heights(grid: Omit<Grid, "z">, geos: THREE.BufferGeometry[], side: 1 | -1, dx = 0, dy = 0): Grid {
  const { x, y, w, h } = grid;
  const z = new Float32Array(w * h).fill(-side * Infinity);
  for (const g of geos) {
    const p = g.attributes.position, index = g.index;
    const n = index ? index.count : p.count;
    for (let i = 0; i < n; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => index ? index.getX(i + k) : i + k);
      const ax = (p.getX(a) + dx - x) / CELL, ay = (p.getY(a) + dy - y) / CELL, az = p.getZ(a);
      const bx = (p.getX(b) + dx - x) / CELL, by = (p.getY(b) + dy - y) / CELL, bz = p.getZ(b);
      const cx = (p.getX(c) + dx - x) / CELL, cy = (p.getY(c) + dy - y) / CELL, cz = p.getZ(c);
      const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(det) < 1e-9) continue; // a vertical wall covers no cells
      const x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx))), y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)));
      for (let v = Math.max(0, Math.ceil(Math.min(ay, by, cy))); v <= y1; v++) {
        for (let u = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); u <= x1; u++) {
          const s = ((u - ax) * (cy - ay) - (cx - ax) * (v - ay)) / det;
          const t = ((bx - ax) * (v - ay) - (u - ax) * (by - ay)) / det;
          if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue;
          const at = az + s * (bz - az) + t * (cz - az), k = v * w + u;
          if ((at - z[k]) * side > 0) z[k] = at;
        }
      }
    }
  }
  return { ...grid, z };
}

/**
 * Where the hand goes, in the clicker's own millimetres, so that the shell's
 * underside rests on the skin with the shell centred on the palm.
 */
export function handUnder(hand: THREE.BufferGeometry, parts: Pick<Model["parts"][number], "stage" | "geo">[]): [number, number, number] {
  const shell = parts.filter((p) => p.stage === "shell").map((p) => p.geo);
  const box = new THREE.Box3();
  for (const g of shell) { g.computeBoundingBox(); box.union(g.boundingBox!); }
  if (box.isEmpty()) return [0, 0, 0];
  const x = (box.min.x + box.max.x) / 2, y = (box.min.y + box.max.y) / 2;
  const grid = { x: box.min.x, y: box.min.y, w: Math.floor((box.max.x - box.min.x) / CELL) + 1, h: Math.floor((box.max.y - box.min.y) / CELL) + 1 };
  const under = heights(grid, shell, -1).z, skin = heights(grid, [hand], 1, x, y).z;
  let gap = Infinity;
  for (let i = 0; i < under.length; i++) gap = Math.min(gap, under[i] - skin[i]);
  return [x, y, (Number.isFinite(gap) ? gap : box.min.z) + SINK];
}
