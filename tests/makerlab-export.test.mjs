import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry } from "three";
import "tsx";

const { exportObj } = await import("../lib/exportObj.ts");
const { filamentColors, printGroups, readProjectFile, zipProject } = await import("../lib/export3mf.ts");

const part = (key, stage, color, print = true) =>
  ({ key, name: `${key}\npart`, stage, color, print, geo: new BoxGeometry(20, 20, 8).translate(0, 0, 30) });
const parts = [
  part("lid", "lid", "#FDFCF8"), part("sw-pins", "switch", "#ffff00", false), part("shell", "shell", "#aAbBcC"),
  part("art-0", "lid", "#345678"), part("charm", "shell", "#aabbcc"), part("cap", "cap", "#123456"),
];

test("MakerLab gets every printable part as its own coloured, closed mesh resting on the bed", () => {
  const { buffer, mtl } = exportObj(parts, " Love\nclicker ");
  assert.ok(buffer instanceof ArrayBuffer);
  const lines = new TextDecoder().decode(buffer).trim().split("\n");
  const pick = (tag) => lines.filter(l => l.startsWith(tag + " ")).map(l => l.slice(tag.length + 1));
  assert.deepEqual(pick("o"), ["Love clicker"]); // the object name in Bambu Studio
  assert.deepEqual(pick("g"), ["shell part", "charm part", "art-0 part", "lid part", "cap part"]);

  // materials keep the editor's filament order, one per colour
  const materials = [...mtl.matchAll(/newmtl c_(\w+)\nKd ([\d.]+) ([\d.]+) ([\d.]+)/g)];
  assert.deepEqual(materials.map(m => "#" + m[1].toLowerCase()), filamentColors(printGroups(parts)));
  for (const [, hex, ...kd] of materials) assert.equal(kd.map(v => Math.round(v * 255).toString(16).padStart(2, "0")).join("").toUpperCase(), hex);
  const known = new Set(materials.map(m => "c_" + m[1]));
  assert.ok(pick("usemtl").every(m => known.has(m)));

  const verts = pick("v").map(l => l.split(" ").map(Number));
  assert.equal(Math.min(...verts.map(v => v[2])), 0);
  const faces = pick("f").map(l => l.split(" ").map(Number));
  assert.equal(faces.length, 5 * 12);
  assert.equal(Math.max(...faces.flat()), verts.length);
  // every edge is shared by two triangles that run along it in opposite directions
  const edges = new Set(faces.flatMap(([a, b, c]) => [[a, b], [b, c], [c, a]].map(e => e.join())));
  assert.ok([...edges].every(e => edges.has(e.split(",").reverse().join())));
  // outward normals: positive volume, also for the lid that is turned over
  const volume = faces.reduce((sum, f) => {
    const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = f.map(i => verts[i - 1]);
    return sum + (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }, 0);
  assert.ok(Math.abs(volume - 5 * 20 * 20 * 8) < 1);
  assert.throws(() => exportObj([], "x"), /nothing to export/i);
});

test("a project saved in MakerLab opens again from its zip", async () => {
  const json = JSON.stringify({ v: 1, name: "Bun" });
  assert.equal(await readProjectFile(new File([await zipProject(json, "Bun")], "Bun.makerlab.zip")), json);
  assert.equal(await readProjectFile(new File([json], "Bun.makerlab.json")), json);
  await assert.rejects(readProjectFile(new File(["nope"], "x.zip")));
});
