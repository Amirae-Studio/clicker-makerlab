import * as THREE from "three";
import type { SculptOptions } from "./starters";
import type { Design } from "./types";

/** Parts sculpted by tools/blender/ice_cream.py, by file and then by name. */
export type SculptFiles = Record<string, Record<string, THREE.BufferGeometry>>;

export const SCOOP_FILES: Record<SculptOptions["scoop"], string> = {
  "Soft serve": "soft", Twist: "twist", Scoop: "scoop", "Double scoop": "double", Trio: "trio",
};

/** A JSON directory followed by int16 positions and uint16 faces per part. */
export function readSculpt(data: ArrayBuffer) {
  const length = new DataView(data).getUint32(0, true);
  const { scale, parts } = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, length))) as {
    scale: number; parts: { name: string; vertices: number; faces: number }[];
  };
  let at = 4 + length;
  return Object.fromEntries(parts.map(({ name, vertices, faces }) => {
    const packed = new Int16Array(data.slice(at, at += vertices * 6));
    const index = new Uint16Array(data.slice(at, at += faces * 6));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(Float32Array.from(packed, v => v * scale), 3));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.computeVertexNormals();
    return [name, geo];
  }));
}

const loaded: SculptFiles = {};
const pending = new Map<string, Promise<void>>();

/** Fetch just the sculpts this design uses. Later builds reuse them. */
export async function loadIceCream(d: Design): Promise<SculptFiles> {
  if (d.starter !== "icecream") return loaded;
  const names = [SCOOP_FILES[d.sculpt.scoop] ?? "soft", ...(d.sculpt.topping !== "None" ? ["toppers"] : [])];
  await Promise.all(names.map(name => {
    if (!pending.has(name)) pending.set(name, (async () => {
      const response = await fetch(`/models/ice-cream/${name}.bin`);
      if (!response.ok) throw new Error("Could not load the ice cream. Reload the page to retry.");
      loaded[name] = readSculpt(await response.arrayBuffer());
    })().catch(error => { pending.delete(name); throw error; }));
    return pending.get(name);
  }));
  return loaded;
}
