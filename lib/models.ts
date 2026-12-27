import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { asset } from "./assets";
import { prepareRecess } from "./recessedLid";
import type { SculptFiles } from "./iceCreamModels";

/** The supplied clicker mechanism parts (public/models). */
export interface MechModels {
  socket: THREE.BufferGeometry;   // clicker-base: 24×24×18 MX switch socket
  dome: THREE.BufferGeometry;     // clicker-top: 18×18×10 cup keycap with cross hole
  slimSocket: THREE.BufferGeometry; // clicker-base2: switch-shaped hole, cut out of the stem-set socket
  recess: THREE.BufferGeometry; // clicker-top3: recessed cross and housing pocket
  stem: THREE.BufferGeometry;     // clicker-top2: 6 mm cross-stem plug
  /** ice cream and toppings baked in Blender, loaded only for those starters */
  iceCream?: SculptFiles;
}

const FILES: Record<Exclude<keyof MechModels, "iceCream">, string> = {
  socket: "/models/clicker-base.stl",
  dome: "/models/clicker-top.stl",
  slimSocket: "/models/clicker-base2.stl",
  recess: "/models/clicker-top3.stl",
  stem: "/models/clicker-top2.stl",
};

let pending: Promise<MechModels> | null = null;

/** Load every part, centred on x/y with its lowest point at z = 0. */
export function loadModels(): Promise<MechModels> {
  pending ??= (async () => {
    const loader = new STLLoader();
    const out = {} as MechModels;
    await Promise.all((Object.keys(FILES) as (keyof typeof FILES)[]).map(async (k) => {
      const response = await fetch(asset(FILES[k]));
      if (!response.ok) throw new Error(`Could not load ${FILES[k]}`);
      const g = loader.parse(await response.arrayBuffer());
      g.computeBoundingBox();
      const b = g.boundingBox!;
      g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -b.min.z);
      if (k === "recess") prepareRecess(g);
      g.deleteAttribute("normal");
      g.computeVertexNormals();
      out[k] = g;
    }));
    return out;
  })();
  return pending;
}

/** Height of a part (mm). */
export const heightOf = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!.max.z - g.boundingBox!.min.z; };
