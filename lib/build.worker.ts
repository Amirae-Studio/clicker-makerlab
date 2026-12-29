/// <reference lib="webworker" />
/**
 * Builds the 3D model off the main thread, so the page never freezes
 * (even for a big photo). Only the newest request is built.
 */
import type { Font } from "opentype.js";
import { artInMm, buildModel, type Model } from "./build";
import { loadModels } from "./models";
import { loadIceCream } from "./iceCreamModels";
import { loadCherryMx } from "./cherryMx";
import { checkFit, optimizeFit, type FitResult } from "./fitCheck";
import { loadFont } from "./fonts";
import { tileFromSrc } from "./tiles";
import type { TileSampler } from "./shell";
import type { Artwork, Design } from "./types";
import type { Paths } from "./geom";
import type { Paint } from "./filaments";

export interface BuildRequest { id: number; design: Design; art: Artwork | null; locked: Paths | null; paint: Paint | null }
export interface FitRequest { kind: "fit"; id: number; optimize: boolean }
export type FitReply = { kind: "fit"; id: number } & ({ result: FitResult } | { error: string });
export interface WirePart { upright?: boolean; look?: string; key: string; name: string; color: string; stage: Model["parts"][number]["stage"]; print: boolean; pos: Float32Array; nrm: Float32Array | null }
export type BuildReply =
  | { id: number; ok: true; model: Omit<Model, "parts"> & { parts: WirePart[] }; missing: string[]; ms: number }
  | { id: number; ok: false; error: string };

const modelsP = loadModels().catch(() => null);
const fonts = new Map<string, Font>();
const badFonts = new Set<string>();
let tileKey = "", tile: TileSampler | null = null;

let next: BuildRequest | null = null, busy = false;
// WirePart transfers copies, so we can test the exact meshes sent to the
// editor and rebuild a repair with the same assets and locked silhouette.
let latest: { id: number; model: Model; build: (d: Design) => Model; design: Design } | null = null;
self.onmessage = (e: MessageEvent<BuildRequest | FitRequest>) => {
  if ("kind" in e.data) return void inspect(e.data);
  latest = null;
  next = e.data;
  if (!busy) void pump();
};

async function inspect({ id, optimize }: FitRequest) {
  try {
    const mx = await loadCherryMx();
    if (!latest || latest.id !== id) throw new Error("The design changed. Please try exporting again.");
    const { design, model, build } = latest;
    const result = optimize ? optimizeFit(design, model, mx, build) : { issues: checkFit(model, mx) };
    self.postMessage({ kind: "fit", id, result } satisfies FitReply);
  } catch (err) {
    self.postMessage({ kind: "fit", id, error: String((err as Error)?.message ?? err) } satisfies FitReply);
  }
}

async function pump() {
  busy = true;
  while (next) {
    const r = next; next = null;
    try { await handle(r); } catch (err) { self.postMessage({ id: r.id, ok: false, error: String((err as Error)?.message ?? err) } satisfies BuildReply); }
  }
  busy = false;
}

async function handle({ id, design, art, locked, paint }: BuildRequest) {
  const t0 = performance.now();
  const models = await modelsP;
  if (!models) throw new Error("Could not load the switch parts. Reload the page to retry.");
  if (design.starter === "icecream") models.iceCream = await loadIceCream(design);
  const fam = [...new Set([...design.texts.map((t) => t.font), design.under.text ? design.under.font : ""].filter((f) => f && !fonts.has(f) && !badFonts.has(f)))];
  const missing: string[] = [];
  await Promise.all(fam.map((f) => loadFont(f).then((font) => fonts.set(f, font)).catch(() => { badFonts.add(f); missing.push(f); })));
  const cu = design.shell.custom;
  const key = design.shell.texture === "custom" ? `${cu.src.length}:${cu.src.slice(-64)}:${cu.invert}` : "";
  if (key !== tileKey) { tileKey = key; tile = key ? await tileFromSrc(cu.src, cu.invert).catch(() => null) : null; }
  if (next) return; // a newer design arrived while we were loading: skip this one
  const build = (d: Design) => buildModel({ design: d, art, artGeo: artInMm(art, d), fonts, models, lockedOutline: locked, tile, paint });
  const m = build(design);
  latest = { id, model: m, design, build };
  const transfer: Transferable[] = [];
  const parts: WirePart[] = m.parts.map((p) => {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = new Float32Array(g.attributes.position.array as Float32Array);
    const nrm = g.attributes.normal ? new Float32Array(g.attributes.normal.array as Float32Array) : null;
    transfer.push(pos.buffer); if (nrm) transfer.push(nrm.buffer);
    return { key: p.key, name: p.name, color: p.color, stage: p.stage, print: p.print, upright: p.upright, look: p.look, pos, nrm };
  });
  const reply: BuildReply = { id, ok: true, model: { ...m, parts }, missing, ms: Math.round(performance.now() - t0) };
  self.postMessage(reply, { transfer });
}
