"use client";
import JSZip from "jszip";
import * as THREE from "three";
import type { Part } from "./build";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const hex6 = (c: string) => c.replace("#", "").slice(0, 6).padEnd(6, "0").toUpperCase();
const IDENT = "1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1";
const BBS = "01.10.00.00";

interface Group { name: string; parts: Part[] }

/** Print groups: every stage becomes its own object, laid flat on the bed. */
export function printGroups(parts: Part[]): Group[] {
  const by = (s: Part["stage"]) => parts.filter((p) => p.print && p.stage === s);
  return [
    { name: "Shell", parts: by("shell") },
    { name: "Button top", parts: by("lid") },
    { name: "Keycap", parts: by("cap") },
  ].filter((g) => g.parts.length);
}

function weld(geo: THREE.BufferGeometry, M: THREE.Matrix4) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position, v = new THREE.Vector3(), map = new Map<string, number>();
  const verts: number[] = [], idx: number[] = [], tris: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(M);
    const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    let id = map.get(key);
    if (id === undefined) { id = verts.length / 3; map.set(key, id); verts.push(+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)); }
    idx.push(id);
  }
  for (let i = 0; i < idx.length; i += 3)
    if (idx[i] !== idx[i + 1] && idx[i + 1] !== idx[i + 2] && idx[i] !== idx[i + 2]) tris.push(idx[i], idx[i + 1], idx[i + 2]);
  return { verts, tris };
}

/** Pack the groups on the bed (side by side), each resting at z = 0. */
function layout(groups: Group[], bedW: number, bedD: number) {
  const GAP = 8;
  const items = groups.map((g) => {
    const b = new THREE.Box3();
    g.parts.forEach((p) => { p.geo.computeBoundingBox(); b.union(p.geo.boundingBox!); });
    return { g, b, w: b.max.x - b.min.x, d: b.max.y - b.min.y };
  });
  const total = items.reduce((s, it) => s + it.w, 0) + GAP * (items.length - 1);
  let x = (bedW - total) / 2;
  return items.map((it) => {
    const M = new THREE.Matrix4().makeTranslation(x - it.b.min.x, bedD / 2 - (it.b.min.y + it.b.max.y) / 2, -it.b.min.z);
    x += it.w + GAP;
    return { ...it, M };
  });
}

/** Multi-colour 3MF that opens with colours assigned in Bambu Studio / OrcaSlicer (and any 3MF viewer). */
export async function export3mf(parts: Part[], bedW: number, bedD: number, title: string): Promise<Blob> {
  const groups = printGroups(parts);
  const cols = [...new Set(groups.flatMap((g) => g.parts.map((p) => p.color.toLowerCase())))];
  let nid = 2;
  const res: string[] = [], items: string[] = [], cfg: string[] = [];
  for (const it of layout(groups, bedW, bedD)) {
    const comps: string[] = [], meta: string[] = [];
    for (const p of it.g.parts) {
      const { verts, tris } = weld(p.geo, it.M);
      if (!tris.length) continue;
      const ci = cols.indexOf(p.color.toLowerCase()), id = nid++;
      const vs: string[] = [], ts: string[] = [];
      for (let i = 0; i < verts.length; i += 3) vs.push(`<vertex x="${verts[i]}" y="${verts[i + 1]}" z="${verts[i + 2]}"/>`);
      for (let i = 0; i < tris.length; i += 3) ts.push(`<triangle v1="${tris[i]}" v2="${tris[i + 1]}" v3="${tris[i + 2]}"/>`);
      res.push(`<object id="${id}" type="model" pid="1" pindex="${ci}" name="${esc(p.name)}"><mesh><vertices>${vs.join("")}</vertices><triangles>${ts.join("")}</triangles></mesh></object>`);
      comps.push(`<component objectid="${id}"/>`);
      meta.push(`<part id="${id}" subtype="normal_part"><metadata key="name" value="${esc(p.name)}"/><metadata key="matrix" value="${IDENT}"/><metadata key="extruder" value="${ci + 1}"/></part>`);
    }
    if (!comps.length) continue;
    const gid = nid++;
    res.push(`<object id="${gid}" type="model" name="${esc(it.g.name)}"><components>${comps.join("")}</components></object>`);
    items.push(`<item objectid="${gid}" printable="1"/>`);
    cfg.push(`<object id="${gid}"><metadata key="name" value="${esc(it.g.name)}"/><metadata key="extruder" value="1"/>${meta.join("")}</object>`);
  }
  const model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">`
    + `<metadata name="Application">BambuStudio-${BBS}</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><metadata name="Title">${esc(title)}</metadata>`
    + `<resources><basematerials id="1">${cols.map((c, i) => `<base name="Filament ${i + 1}" displaycolor="#${hex6(c)}FF"/>`).join("")}</basematerials>${res.join("")}</resources><build>${items.join("")}</build></model>`;
  const n = cols.length, fill = (v: string) => Array(n).fill(v);
  const project = {
    filament_colour: cols.map((c) => "#" + hex6(c)), filament_diameter: fill("1.75"), filament_type: fill("PLA"),
    filament_vendor: fill("Generic"), filament_settings_id: fill("Generic PLA"), nozzle_temperature: fill("220"),
    nozzle_temperature_initial_layer: fill("220"), from: "project", name: "project_settings", version: BBS,
  };
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="text/xml"/></Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`);
  zip.file("3D/3dmodel.model", model);
  zip.file("Metadata/model_settings.config", `<?xml version="1.0" encoding="UTF-8"?>\n<config>${cfg.join("")}</config>`);
  zip.file("Metadata/project_settings.config", JSON.stringify(project, null, 4));
  return zip.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/vnd.ms-package.3dmanufacturing-3dmodel+xml" });
}

/** One binary STL per print group, zipped. */
export async function exportStlZip(parts: Part[]): Promise<Blob> {
  const zip = new JSZip();
  for (const g of printGroups(parts)) {
    const tris: number[] = [];
    let minZ = Infinity;
    for (const p of g.parts) { p.geo.computeBoundingBox(); minZ = Math.min(minZ, p.geo.boundingBox!.min.z); }
    for (const p of g.parts) {
      const geo = p.geo.index ? p.geo.toNonIndexed() : p.geo, a = geo.attributes.position;
      for (let i = 0; i < a.count; i++) tris.push(a.getX(i), a.getY(i), a.getZ(i) - minZ);
    }
    const n = tris.length / 9, buf = new ArrayBuffer(84 + n * 50), dv = new DataView(buf);
    dv.setUint32(80, n, true);
    for (let t = 0; t < n; t++) {
      const o = 84 + t * 50;
      for (let k = 0; k < 9; k++) dv.setFloat32(o + 12 + k * 4, tris[t * 9 + k], true);
    }
    zip.file(`${g.name.toLowerCase().replace(/\s+/g, "-")}.stl`, buf);
  }
  return zip.generateAsync({ type: "blob" });
}

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
