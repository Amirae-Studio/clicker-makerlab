import { validateShellGeometry } from "./lib/validate.ts";
const design = {
  shape: { id: "circle", size: 40, border: 2, smooth: 1, artScale: 1, artX: 0, artY: 0, artRot: 0, lock: false },
  shell: { texture: "smooth", depth: 0, period: 0, extra: 0, soft: 0, twist: 0, wall: 2, band: false, bandHeight: 2, skirt: false, custom: { kind: "none", rows: 0 } },
  colors: {}, fit: {}, mech: {}, relief: {}, under: {}, texts: [], charm: {}
};
const r = validateShellGeometry(design);
console.log("overall:", r.overall);
for (const [k, v] of Object.entries(r.params)) {
  if (v.state !== "normal") console.log(k, v.state, v.message);
}
