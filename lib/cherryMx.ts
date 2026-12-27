import * as THREE from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { asset } from "./assets";
import type { Model } from "./build";

export type SwitchView = "cutaway" | "isolated" | "exploded";
export const MX_STROKE = 4;
export const mxAngle = (degrees: number, dome: boolean) => degrees - (dome ? 0 : 90);
export const MX_FINISH = { lower: "#242535", upper: "#424658", pins: "#dfa34d" };
export type CherryMx = Record<keyof typeof MX_FINISH | "stem", THREE.BufferGeometry>;

/** The Autodesk file is one connected surface. Its mounting flange is at
 * Z=217.01 and its cross axis at (5, -1225). Ten file units equal one mm. */
export function parseCherryMx(source: string): CherryMx {
  const obj = new OBJLoader().parse(source);
  const mesh = obj.children[0] as THREE.Mesh;
  if (!mesh?.isMesh) throw new Error("Missing Cherry MX mesh");
  const g = mesh.geometry.translate(-5, 1225, -217.01).scale(.1, .1, .1);
  const { position, normal } = g.attributes;
  const groups = { lower: [], upper: [], pins: [], stem: [] } as Record<keyof CherryMx, number[]>;
  for (let i = 0; i < position.count; i += 3) {
    const z = [position.getZ(i), position.getZ(i + 1), position.getZ(i + 2)];
    // Separate along the moulded shoulder at 6.043 mm. Only the two
    // contact blades reach -7.628 mm, the locating peg extends further.
    const group = Math.max(...z) > 6.044 ? groups.stem
      : z.some(h => Math.abs(h + 7.628) < .001) ? groups.pins
      : Math.max(...z) > .001 ? groups.upper : groups.lower;
    group.push(i, i + 1, i + 2);
  }
  function part(indices: number[]) {
    const geometry = new THREE.BufferGeometry();
    for (const [name, attr] of [["position", position], ["normal", normal]] as const) {
      const values = indices.flatMap(i => [attr.getX(i), attr.getY(i), attr.getZ(i)]);
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, 3));
    }
    return geometry;
  }
  return { lower: part(groups.lower), upper: part(groups.upper), pins: part(groups.pins), stem: part(groups.stem) };
}

/** The viewport centres the assembly on the switch axis. The hardware
 * stays at physical scale when the user tunes the printed socket fit. */
export function switchMount(model: Pick<Model, "mech" | "mechAngle" | "dims">) {
  return {
    position: [model.mech[0], model.mech[1], model.dims.plateZ] as [number, number, number],
    // The clip reliefs in clicker-base2 run along X. In the OBJ the
    // retaining clips face ±Y. The dome socket is symmetric.
    rotation: THREE.MathUtils.degToRad(mxAngle(model.mechAngle, model.dims.dome)),
  };
}

let pending: Promise<CherryMx> | undefined;
export function loadCherryMx() {
  pending ??= fetch(asset("/models/cherry_mx_reference_2020.obj")).then(async response => {
    if (!response.ok) throw new Error("Missing switch preview");
    return parseCherryMx(await response.text());
  }).catch(error => {
    pending = undefined;
    throw error;
  });
  return pending;
}
