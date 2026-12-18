/// <reference lib="webworker" />
/**
 * Builds the 3D model off the main thread, so the page never freezes
 * (even for a big photo). Only the newest request is built.
 */
import type { Font } from "opentype.js";
import { artInMm, buildModel, type Model } from "./build";
import { loadModels, type MechModels } from "./models";
import { loadFont } from "./fonts";
import { tileFromSrc } from "./tiles";
import type { TileSampler } from "./shell";
import type { Artwork, Design } from "./types";
import type { Paths } from "./geom";
import { validateShellGeometry, getValidationSummary } from "./validate";

export interface BuildRequest { id: number; design: Design; art: Artwork | null; locked: Paths | null }
export interface WirePart { key: string; name: string; color: string; stage: Model["parts"][number]["stage"]; print: boolean; pos: Float32Array; nrm: Float32Array | null }
export type BuildReply =
  | { id: number; ok: true; model: Omit<Model, "parts"> & { parts: WirePart[] }; missing: string[]; ms: number }
  | { id: number; ok: false; error: string };

let models: MechModels | null = null;
const modelsP = loadModels().then((m) => (models = m)).catch(() => null);
const fonts = new Map<string, Font>();
const badFonts = new Set<string>();
let tileKey = "", tile: TileSampler | null = null;

let next: BuildRequest | null = null, busy = false;
self.onmessage = (e: MessageEvent<BuildRequest>) => { next = e.data; if (!busy) void pump(); };

async function pump() {
  busy = true;
  while (next) {
    const r = next; next = null;
    try { await handle(r); } catch (err) { self.postMessage({ id: r.id, ok: false, error: String((err as Error)?.message ?? err) } satisfies BuildReply); }
  }
  busy = false;
}

async function handle({ id, design, art, locked }: BuildRequest) {
  const t0 = performance.now();
  await modelsP;

  /* ---------- geometry safety validation (runs BEFORE any expensive geometry) ---------- */
  const validation = validateShellGeometry(design);
  const summary = getValidationSummary(validation);
  if (validation.overall === "error") {
    self.postMessage({ id, ok: false, error: [...summary.errors, ...summary.warnings].join("; ") } satisfies BuildReply);
    return;
  }

  const fam = [...new Set([...design.texts.map((t) => t.font), design.under.text ? design.under.font : ""].filter((f) => f && !fonts.has(f) && !badFonts.has(f)))];
  const missing: string[] = [];
  await Promise.all(fam.map((f) => loadFont(f).then((font) => fonts.set(f, font)).catch(() => { badFonts.add(f); missing.push(f); })));
  const cu = design.shell.custom;
  const key = design.shell.texture === "custom" ? `${cu.src.length}:${cu.src.slice(-64)}:${cu.invert}` : "";
  if (key !== tileKey) { tileKey = key; tile = key ? await tileFromSrc(cu.src, cu.invert).catch(() => null) : null; }
  if (next) return; // a newer design arrived while we were loading: skip this one
  const artGeo = artInMm(art, design);
  const m = buildModel({ design, art, artGeo, fonts, models, lockedOutline: locked, tile });
  const transfer: Transferable[] = [];
  const parts: WirePart[] = m.parts.map((p) => {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = new Float32Array(g.attributes.position.array as Float32Array);
    const nrm = g.attributes.normal ? new Float32Array(g.attributes.normal.array as Float32Array) : null;
    transfer.push(pos.buffer); if (nrm) transfer.push(nrm.buffer);
    return { key: p.key, name: p.name, color: p.color, stage: p.stage, print: p.print, pos, nrm };
  });
  const reply: BuildReply = { id, ok: true, model: { ...m, parts }, missing, ms: Math.round(performance.now() - t0) };
  self.postMessage(reply, { transfer });
}
