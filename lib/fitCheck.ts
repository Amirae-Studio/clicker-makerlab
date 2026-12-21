import { edgePicture, type Design } from "./types";
import * as THREE from "three";
import type { Model } from "./build";
import { type CherryMx, MX_STROKE, switchMount } from "./cherryMx";

export type FitCode = "socket" | "floor" | "top" | "cross" | "rim" | "travel" | "placement" | "engagement";
export interface FitIssue { code: FitCode; message: string; at?: number }

// Depth maps along the actual press axis. Each printed group is approached
// from one side. Maxima on the base and minima on the top also catch a part
// already embedded at rest, where a triangle intersection alone can miss it.
class Grid {
  readonly width: number;
  readonly height: number;
  readonly x: number;
  readonly y: number;
  constructor(box: THREE.Box3, readonly pitch: number) {
    this.width = Math.ceil((box.max.x - box.min.x) / pitch);
    this.height = Math.ceil((box.max.y - box.min.y) / pitch);
    this.x = box.min.x + pitch * .47;
    this.y = box.min.y + pitch * .53;
    if (this.width * this.height > 6_000_000) throw new Error("Model too large for a reliable fit check.");
  }

  surface(meshes: THREE.BufferGeometry[], side: "low" | "high") {
    const { width, height } = this;
    const low = side === "low";
    const depths = new Float32Array(width * height).fill(low ? Infinity : -Infinity);
    this.scan(meshes, (at, depth) => {
      if (low ? depth < depths[at] : depth > depths[at]) depths[at] = depth;
    });
    return depths;
  }

  // The latch projects underneath a retaining ledge. Where their projected
  // envelopes overlap, compare actual solid intervals along the column.
  overlaps(upper: THREE.BufferGeometry[], lower: THREE.BufferGeometry[], bottom: Float32Array) {
    const top = this.surface(lower, "high");
    const events = new Map<number, { z: number; body: number; base: number }[]>();
    const collect = (body: boolean) => (at: number, z: number, direction: number) => {
      if (bottom[at] >= top[at] - .005) return;
      let list = events.get(at);
      if (!list) events.set(at, list = []);
      list.push({ z, body: body ? direction : 0, base: body ? 0 : direction });
    };
    this.scan(upper, collect(true));
    this.scan(lower, collect(false));
    for (const list of events.values()) {
      list.sort((a, b) => a.z - b.z);
      let body = 0, base = 0, previous = 0;
      for (const e of list) {
        if (body && base && e.z - previous > .005) return true;
        body += e.body;
        base += e.base;
        previous = e.z;
      }
    }
    return false;
  }

  private scan(meshes: THREE.BufferGeometry[], hit: (at: number, depth: number, direction: number) => void) {
    const { width, height, pitch } = this;
    for (const g of meshes) {
      const p = g.attributes.position, index = g.index;
      const count = index ? index.count : p.count;
      for (let i = 0; i < count; i += 3) {
        const a = index ? index.getX(i) : i;
        const b = index ? index.getX(i + 1) : i + 1;
        const c = index ? index.getX(i + 2) : i + 2;
        const x = (p.getX(a) - this.x) / pitch, y = (p.getY(a) - this.y) / pitch;
        const u = (p.getX(b) - p.getX(a)) / pitch, v = (p.getY(b) - p.getY(a)) / pitch;
        const w = (p.getX(c) - p.getX(a)) / pitch, h = (p.getY(c) - p.getY(a)) / pitch;
        const det = u * h - w * v;
        if (Math.abs(det) < 1e-10) continue; // vertical face
        const x0 = Math.max(0, Math.ceil(x + Math.min(0, u, w)));
        const x1 = Math.min(width - 1, Math.floor(x + Math.max(0, u, w)));
        if (x1 < x0) continue;
        const y0 = Math.max(0, Math.ceil(y + Math.min(0, v, h)));
        const y1 = Math.min(height - 1, Math.floor(y + Math.max(0, v, h)));
        const z = p.getZ(a), dzB = p.getZ(b) - z, dzC = p.getZ(c) - z;
        for (let j = y0; j <= y1; j++) {
          // Restrict the scan to the triangle's span on this row.
          const dy = j - y;
          const ab = v && dy / v >= 0 && dy / v <= 1 ? x + u * dy / v : NaN;
          const ac = h && dy / h >= 0 && dy / h <= 1 ? x + w * dy / h : NaN;
          const bc = h !== v ? x + u + (w - u) * (dy - v) / (h - v) : NaN;
          const left = Number.isNaN(ab) ? bc : ab, right = Number.isNaN(ac) ? bc : ac;
          const end = Math.min(x1, Math.floor(Math.max(left, right) + 1e-7));
          for (let k = Math.max(x0, Math.ceil(Math.min(left, right) - 1e-7)); k <= end; k++) {
            const dx = k - x;
            const depth = z + ((dx * h - dy * w) * dzB + (dy * u - dx * v) * dzC) / det;
            hit(j * width + k, depth, det < 0 ? 1 : -1);
          }
        }
      }
    }
  }
}

// For a vertical translation, the first contact distance is the minimum
// gap over all sampled columns. This sweeps the whole stroke, not just
// the end poses. A negative gap means an overlap at rest.
function gap(top: Float32Array, bottom: Float32Array) {
  let min = Infinity;
  for (let i = 0; i < top.length; i++) min = Math.min(min, top[i] - bottom[i]);
  return min;
}

export function checkFit(m: Model, mx: CherryMx): FitIssue[] {
  const moving: THREE.BufferGeometry[] = [], socket: THREE.BufferGeometry[] = [], base: THREE.BufferGeometry[] = [];
  const box = new THREE.Box3();
  for (const p of m.parts) {
    if (!p.print) continue;
    const g = p.geo;
    if (!g.attributes.position.count || !g.attributes.position.array.every(Number.isFinite))
      throw new Error("Invalid geometry in " + p.name);
    g.computeBoundingBox();
    // The print-bed pad is removed before the switch is installed.
    if (p.stage === "support") continue;
    box.union(g.boundingBox!);
    if (p.stage === "lid" || p.stage === "cap") moving.push(g);
    else if (p.key === "socket") socket.push(g);
    else if (p.stage === "shell") base.push(g);
  }
  if (!socket.length || !base.length || !m.parts.some(p => p.print && p.key === "lid"))
    throw new Error("A required clicker part is missing.");
  const mount = switchMount(m);
  const placed = (g: THREE.BufferGeometry) => g.clone().rotateZ(mount.rotation).translate(...mount.position);
  const body = [mx.lower, mx.upper, mx.pins].map(placed);
  const stem = placed(mx.stem);
  const range = new THREE.Box3();
  for (const g of body) { g.computeBoundingBox(); range.union(g.boundingBox!); }
  const local = new Grid(range, .04);
  const all = new Grid(box, .12);
  const lid = local.surface(moving, "low");
  const bottom = local.surface(body, "low");
  const cross = local.surface([stem], "high");
  const issues: FitIssue[] = [];
  function contact(code: FitCode, message: string, distance: number, stroke = 0) {
    if (distance < stroke - .005)
      issues.push({ code, message, at: Math.max(0, distance) });
  }
  contact("top", "The button top or its inner wall hits the MX housing.", gap(lid, local.surface(body, "high")), MX_STROKE);
  contact("cross", "The button top overlaps the moving MX cross or its shoulder.", gap(lid, cross));
  // Check the four solid quadrants between the arms of the cross. Simply
  // raising a cap clear of the switch must not count as a successful repair.
  const sample = (x: number, y: number) => {
    const c = Math.cos(mount.rotation), s = Math.sin(mount.rotation);
    return Math.round((m.mech[0] + c * x - s * y - local.x) / local.pitch)
      + local.width * Math.round((m.mech[1] + s * x + c * y - local.y) / local.pitch);
  };
  const tip = cross[sample(0, 0)];
  if (![1, -1].every(x => [1, -1].every(y => tip - lid[sample(x * 1.3, y * 1.3)] >= 2)))
    issues.push({ code: "engagement", message: "The keycap needs at least 2 mm of grip on the MX cross." });
  if (local.overlaps(body, socket, bottom))
    issues.push({ code: "socket", message: "The socket blocks the switch body, locating peg or contact pins." });
  contact("socket", "The MX stem hits a fixed part of the clicker.",
    gap(local.surface([stem], "low"), local.surface([...socket, ...base], "high")), MX_STROKE);
  contact("floor", "The switch intersects the shell or its floor.", gap(bottom, local.surface(base, "high")));
  contact("rim", "The moving top hits the base, socket or a fixed detail.", gap(all.surface(moving, "low"), all.surface([...base, ...socket], "high")), MX_STROKE);
  if (m.dims.travel < MX_STROKE)
    issues.push({ code: "travel", message: "Allow at least 4 mm of travel for this switch." });
  for (const message of m.warnings) issues.push({ code: "placement", message });
  return issues;
}

export type FitResult = { issues: FitIssue[]; repair?: { design: Design; changes: string[] } };

/** Test each candidate in isolation. An unsuccessful repair must never
 * replace the project or grant permission to download the original. */
export function optimizeFit(original: Design, model: Model, mx: CherryMx, build: (d: Design) => Model): FitResult {
  const issues = checkFit(model, mx);
  if (!issues.length) return { issues };
  const d = structuredClone(original);
  const f = d.fit;
  const changes: string[] = [];
  let remaining = issues;
  const has = (...codes: FitCode[]) => remaining.some(i => codes.includes(i.code));
  const attempt = () => {
    const candidate = build(d);
    remaining = checkFit(candidate, mx);
    if (remaining.length) return;
    const lift = candidate.dims.plateZ - model.dims.plateZ;
    if (lift > .01) changes.push(`Raised the switch and top by ${lift.toFixed(2)} mm to clear the floor.`);
    if (candidate.grown > model.grown + .001) changes.push(`Enlarged the body to fit the socket (${candidate.dims.w.toFixed(1)} × ${candidate.dims.d.toFixed(1)} mm).`);
    return { issues: [], repair: { design: d, changes } };
  };

  if (!f.mxClearance && has("socket", "floor", "top")) {
    f.mxClearance = true;
    changes.push("Reshaped the socket around the switch clips, pins and centre peg.");
    if (has("top")) changes.push("Trimmed the underside of the button around the MX housing.");
  }
  if (f.travel < MX_STROKE || (d.starter && d.mech.kind === "stem" && f.travel > Math.max(.4, f.seat) + 4.31)) {
    f.travel = 4.6;
    changes.push("Set the travel allowance to 4.6 mm.");
  }
  if (f.seat < .4 || has("engagement")) {
    f.seat = .4;
    f.preset = "custom";
    changes.push("Set the keycap seat to 0.4 mm.");
  }
  if (has("cross") && f.capScale < 1) {
    f.capScale = 1;
    f.preset = "custom";
    changes.push("Restored the standard opening for the MX cross.");
  }
  if (has("socket") && f.sockScale < 1) {
    f.sockScale = 1;
    f.preset = "custom";
    changes.push("Restored the standard socket size.");
  }
  if (!f.autoGrow && has("placement")) {
    f.autoGrow = true;
    changes.push("Enabled automatic sizing for the switch.");
  }
  let result = attempt();
  if (!result && !d.mech.auto && has("placement", "floor", "rim", "top")) {
    d.mech.auto = true;
    changes.push("Moved the switch to a position inside the body.");
    result = attempt();
  }
  if (!result && f.guide && has("rim", "top")) {
    f.guideDepth = 1;
    f.skirtGap = Math.max(.6, f.skirtGap);
    f.preset = "custom";
    changes.push("Shortened the inner wall and allowed more space around it.");
    result = attempt();
  }
  // A picture cap grows above the recess, so raising it cannot fix a collision below.
  const insetPicture = edgePicture(d) && d.mech.kind === "stem" && model.artMap;
  if (!result && !d.starter && !insetPicture && d.shell.extra < 20 && has("top", "rim")) {
    d.shell.extra = Math.min(20, d.shell.extra + 2);
    changes.push(`Increased the extra height to ${d.shell.extra} mm.`);
    result = attempt();
  }
  if (!result && !d.shape.lock && has("rim", "placement", "top")) {
    for (const increment of [2, 5, 10]) {
      if (d.shape.size >= 90) break;
      d.shape.size = Math.min(90, original.shape.size + increment);
      result = attempt();
      if (result) {
        changes.push(`Changed the size setting to ${d.shape.size} mm.`);
        break;
      }
    }
  }
  return result ?? { issues };
}
