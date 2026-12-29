"use client";
import JSZip from "jszip";
import * as THREE from "three";
import type { Part } from "./build";
import { FIRST_LAYER } from "./filaments";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export const hex6 = (c: string) => c.replace("#", "").slice(0, 6).padEnd(6, "0").toUpperCase();
const IDENT = "1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1";
const BBS = "01.10.00.00";
export const TWEMOJI_CREDIT = "3D adaptation of Twemoji by Twitter and other contributors (https://github.com/jdecked/twemoji), licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).";

interface Group { name: string; parts: Part[]; flip?: boolean }

/** Print groups: every stage becomes its own object, laid flat on the bed. Sculpted and recessed picture caps print upright. */
export function printGroups(parts: Part[]): Group[] {
  const by = (s: Part["stage"]) => parts.filter((p) => p.print && p.stage === s);
  const lid = by("lid");
  const crown = lid.find(p => p.key === "sculpt-crown");
  // Put the details first so the slicer assigns their overlap to the
  // detail filament. The two large background solids come last.
  const ordered = [...lid.filter(p => p !== crown && p.key !== "lid"), ...lid.filter(p => p === crown || p.key === "lid")];
  return [
    { name: "Shell", parts: by("shell") },
    { name: "Button top", parts: [...ordered, ...by("support")], flip: !crown && !lid.some(p => p.upright) },
    { name: "Keycap", parts: by("cap") },
  ].filter((g) => g.parts.length);
}

/** The UI and slicer must give the same number to each printed colour. */
export function filamentColors(groups: Group[]) {
  return [...new Set(groups.flatMap((g) => g.parts.map((p) => p.color.toLowerCase())))];
}

/** 180° about X: the top's flat picture face goes onto the bed, the wall and plug point up. */
const FLIP = new THREE.Matrix4().makeRotationX(Math.PI);

export function weld(geo: THREE.BufferGeometry, M: THREE.Matrix4) {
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

/** Pack the groups on the bed side by side, each resting at z = 0. */
export function layout(groups: Group[], bedW: number, bedD: number) {
  const GAP = 10;
  const items = groups.map((g) => {
    const R = g.flip ? FLIP : new THREE.Matrix4();
    const b = new THREE.Box3();
    g.parts.forEach((p) => { p.geo.computeBoundingBox(); b.union(p.geo.boundingBox!.clone().applyMatrix4(R)); });
    return { g, R, b, w: b.max.x - b.min.x, d: b.max.y - b.min.y };
  });
  const total = items.reduce((s, it) => s + it.w, 0) + GAP * (items.length - 1);
  let x = (bedW - total) / 2;
  return items.map((it) => {
    const M = new THREE.Matrix4().makeTranslation(x - it.b.min.x, bedD / 2 - (it.b.min.y + it.b.max.y) / 2, -it.b.min.z).multiply(it.R);
    x += it.w + GAP;
    return { ...it, M };
  });
}

const uuid = (n: number, k: number) => `${k.toString(16).padStart(8, "0")}-61cb-4c03-9d28-${n.toString(16).padStart(12, "0")}`;

/**
 * Multi-colour 3MF in Bambu Studio's own project layout (meshes in 3D/Objects, parts with
 * their filament in model_settings.config), so every coloured part opens on its own filament
 * in Bambu Studio / OrcaSlicer. Shades made of thin layers only come out right at the `layer` height they were made for. Plain 3MF viewers get the colours from the base materials.
 */
export async function export3mf(parts: Part[], bedW: number, bedD: number, title: string, twemoji = false, layer?: number): Promise<Blob> {
  const groups = printGroups(parts);
  const cols = filamentColors(groups);
  const zip = new JSZip();
  const NS = `xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06"`;
  const mats = `<basematerials id="1">${cols.map((c, i) => `<base name="Filament ${i + 1}" displaycolor="#${hex6(c)}FF"/>`).join("")}</basematerials>`;
  let pid = 1; // part (mesh) ids, unique across the whole project
  let oid = 1000; // assembled object ids
  const objs: string[] = [], items: string[] = [], cfg: string[] = [], inst: string[] = [], rels: string[] = [];
  for (const it of layout(groups, bedW, bedD)) {
    const meshes: string[] = [], comps: string[] = [], meta: string[] = [];
    const file = `/3D/Objects/object_${objs.length + 1}.model`;
    for (const p of it.g.parts) {
      const { verts, tris } = weld(p.geo, it.M);
      if (!tris.length) continue;
      const ci = cols.indexOf(p.color.toLowerCase()), id = pid++;
      const vs: string[] = [], ts: string[] = [];
      for (let i = 0; i < verts.length; i += 3) vs.push(`<vertex x="${verts[i]}" y="${verts[i + 1]}" z="${verts[i + 2]}"/>`);
      for (let i = 0; i < tris.length; i += 3) ts.push(`<triangle v1="${tris[i]}" v2="${tris[i + 1]}" v3="${tris[i + 2]}" pid="1" p1="${ci}"/>`);
      meshes.push(`<object id="${id}" p:UUID="${uuid(id, 1)}" type="model" pid="1" pindex="${ci}"><mesh><vertices>${vs.join("")}</vertices><triangles>${ts.join("")}</triangles></mesh></object>`);
      comps.push(`<component p:path="${file}" objectid="${id}" p:UUID="${uuid(id, 2)}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>`);
      meta.push(`<part id="${id}" subtype="normal_part"><metadata key="name" value="${esc(p.name)}"/><metadata key="matrix" value="${IDENT}"/><metadata key="source_object_id" value="0"/><metadata key="source_volume_id" value="${meta.length}"/><metadata key="extruder" value="${ci + 1}"/></part>`);
    }
    if (!comps.length) continue;
    const gid = oid++;
    objs.push(file);
    zip.file(file.slice(1), `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" ${NS} requiredextensions="p"><metadata name="BambuStudio:3mfVersion">1</metadata><resources>${mats}${meshes.join("")}</resources><build/></model>`);
    rels.push(`<Relationship Target="${file}" Id="rel-${objs.length}" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>`);
    items.push(`<item objectid="${gid}" p:UUID="${uuid(gid, 3)}" transform="1 0 0 0 1 0 0 0 1 0 0 0" printable="1"/>`);
    cfg.push(`<object id="${gid}"><metadata key="name" value="${esc(it.g.name)}"/><metadata key="extruder" value="${cols.indexOf(it.g.parts[0].color.toLowerCase()) + 1}"/>${meta.join("")}</object>`);
    inst.push(`<model_instance><metadata key="object_id" value="${gid}"/><metadata key="instance_id" value="0"/><metadata key="identify_id" value="${gid}"/></model_instance>`);
    objs[objs.length - 1] = `<object id="${gid}" p:UUID="${uuid(gid, 4)}" type="model"><components>${comps.join("")}</components></object>`;
  }
  const model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" ${NS} requiredextensions="p">`
    + `<metadata name="Application">BambuStudio-${BBS}</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><metadata name="Title">${esc(title)}</metadata>`
    + (twemoji ? `<metadata name="Description">${esc(TWEMOJI_CREDIT)}</metadata>` : "")
    + `<resources>${mats}${objs.join("")}</resources><build p:UUID="${uuid(1, 5)}">${items.join("")}</build></model>`;
  const n = cols.length, fill = (v: string) => Array(n).fill(v);
  // Bambu Studio takes the filament colours from here when the file is opened as a project
  const project = {
    filament_colour: cols.map((c) => "#" + hex6(c)), default_filament_colour: fill(""),
    filament_diameter: fill("1.75"), filament_type: fill("PLA"), filament_ids: fill("GFL99"),
    filament_vendor: fill("Generic"), filament_settings_id: fill("Generic PLA"), filament_map: cols.map(() => "1"),
    nozzle_temperature: fill("220"), nozzle_temperature_initial_layer: fill("220"),
    flush_volumes_matrix: Array(n * n).fill("0").map((_, i) => (i % (n + 1) === 0 ? "0" : "280")), flush_multiplier: ["1"],
    ...(layer && { layer_height: String(layer), initial_layer_print_height: String(FIRST_LAYER) }),
    from: "project", name: "project_settings", version: BBS,
  };
  const plate = `<plate><metadata key="plater_id" value="1"/><metadata key="plater_name" value=""/><metadata key="locked" value="false"/>${inst.join("")}</plate>`;
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="text/xml"/></Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`);
  zip.file("3D/_rels/3dmodel.model.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`);
  zip.file("3D/3dmodel.model", model);
  zip.file("Metadata/model_settings.config", `<?xml version="1.0" encoding="UTF-8"?>\n<config>${cfg.join("")}${plate}</config>`);
  zip.file("Metadata/project_settings.config", JSON.stringify(project, null, 4));
  return zip.generateAsync({ type: "blob", compression: "DEFLATE", mimeType: "application/vnd.ms-package.3dmanufacturing-3dmodel+xml" });
}

/** One binary STL per print group, zipped. */
export async function exportStlZip(parts: Part[], twemoji = false): Promise<Blob> {
  const zip = new JSZip();
  if (twemoji) zip.file("Twemoji.txt", TWEMOJI_CREDIT);
  for (const g of printGroups(parts)) {
    const tris: number[] = [];
    let minZ = Infinity;
    const z = (v: number) => (g.flip ? -v : v);
    for (const p of g.parts) { p.geo.computeBoundingBox(); minZ = Math.min(minZ, z(p.geo.boundingBox!.min.z), z(p.geo.boundingBox!.max.z)); }
    for (const p of g.parts) {
      const geo = p.geo.index ? p.geo.toNonIndexed() : p.geo, a = geo.attributes.position;
      // turned over = 180° about X: y and z change sign, the triangle order stays right
      for (let i = 0; i < a.count; i++) tris.push(a.getX(i), g.flip ? -a.getY(i) : a.getY(i), z(a.getZ(i)) - minZ);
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

/** MakerLab can't hand over a bare JSON file, so a saved project travels in a zip there. */
export async function zipProject(json: string, name: string) {
  return new JSZip().file(`${name}.makerlab.json`, json).generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}

/** The text of a saved project, straight from Save or inside its zip. */
export async function readProjectFile(file: File) {
  if (!/\.zip$/i.test(file.name)) return file.text();
  const entry = (await JSZip.loadAsync(file)).file(/\.json$/i).find((f) => !f.name.startsWith("__MACOSX/"));
  if (!entry) throw new Error("No project in this zip");
  return entry.async("text");
}

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
