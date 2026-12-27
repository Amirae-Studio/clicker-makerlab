import type { Part } from "./build";
import { filamentColors, hex6, layout, printGroups, weld } from "./export3mf";

const oneLine = (name: string) => name.replace(/\s+/g, " ").trim();

/**
 * The same print layout as export3mf, as OBJ + MTL: MakerLab turns it into the
 * 3MF. Millimetres, Z up. The `o` line names the object in Bambu Studio and each
 * `g` names a part with its own material. Materials follow the editor's filament order.
 */
export function exportObj(parts: Part[], title: string): { buffer: ArrayBuffer; mtl: string } {
  const groups = printGroups(parts);
  const encoder = new TextEncoder();
  const blocks: Uint8Array[] = [encoder.encode(`mtllib model.mtl\no ${oneLine(title) || "Clicker"}\n`)];
  let base = 1; // OBJ indices start at 1 and run across the whole file
  for (const { g, M } of layout(groups, 0, 0)) {
    for (const p of g.parts) {
      const { verts, tris } = weld(p.geo, M);
      if (!tris.length) continue;
      const lines = [`g ${oneLine(p.name) || g.name}`, `usemtl c_${hex6(p.color)}`];
      for (let i = 0; i < verts.length; i += 3) lines.push(`v ${verts[i]} ${verts[i + 1]} ${verts[i + 2]}`);
      for (let i = 0; i < tris.length; i += 3) lines.push(`f ${tris[i] + base} ${tris[i + 1] + base} ${tris[i + 2] + base}`);
      base += verts.length / 3;
      blocks.push(encoder.encode(lines.join("\n") + "\n"));
    }
  }
  if (base === 1) throw new Error("There is nothing to export yet.");
  const out = new Uint8Array(blocks.reduce((n, b) => n + b.length, 0));
  let at = 0;
  for (const b of blocks) { out.set(b, at); at += b.length; }
  const mtl = [...new Set(filamentColors(groups).map(hex6))].map((hex) => {
    const kd = [0, 2, 4].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4)).join(" ");
    return `newmtl c_${hex}\nKd ${kd}\n`;
  }).join("\n");
  return { buffer: out.buffer, mtl };
}
