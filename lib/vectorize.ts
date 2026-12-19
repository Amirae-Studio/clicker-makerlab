"use client";
import { BASE_TRACE, TRACE_PRESETS, type Artwork, type Swatch, type TracePreset, type TraceOpts } from "./types";

interface Result {
  quantId: number; width: number; height: number; palette: Swatch[]; borderLabel: number;
  layers: { idx: number; d: string }[];
}

let worker: Worker | null = null;
let job = 0;
let loadedKey = "";
const waiting = new Map<number, { ok: (r: Result) => void; bad: (e: Error) => void; progress?: (s: string, p: number) => void }>();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL("./trace.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e) => {
    const m = e.data, w = waiting.get(m.jobId);
    if (!w) return;
    if (m.type === "progress") w.progress?.(m.stage, m.pct);
    else if (m.type === "result") { waiting.delete(m.jobId); w.ok(m.result); }
    else if (m.type === "error") { waiting.delete(m.jobId); w.bad(new Error(m.message)); }
  };
  return worker;
}

export { rgbHex, colorOf } from "./colors";

/** Draw any image source into a size-limited canvas. */
export async function rasterize(src: string, maxSize: number): Promise<{ data: ImageData; url: string; transparentEdge: number }> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  const w0 = img.naturalWidth || 512, h0 = img.naturalHeight || 512;
  const k = Math.min(1, maxSize / Math.max(w0, h0)) || 1;
  const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  let clear = 0, tot = 0;
  const at = (x: number, y: number) => data.data[(y * w + x) * 4 + 3];
  for (let x = 0; x < w; x++) { tot += 2; if (at(x, 0) < 128) clear++; if (at(x, h - 1) < 128) clear++; }
  for (let y = 0; y < h; y++) { tot += 2; if (at(0, y) < 128) clear++; if (at(w - 1, y) < 128) clear++; }
  return { data, url: c.toDataURL("image/png"), transparentEdge: clear / tot };
}

export function optsFor(preset: TracePreset, colors: number, smoothing: number): TraceOpts {
  const p = TRACE_PRESETS[preset].o;
  return { ...BASE_TRACE, ...p, colors, smoothing, stacking: "stacked" } as TraceOpts;
}

/** Run (or re-run) the tracer. The engine keeps its quantisation between calls, so recolour/merge passes are quick. */
export async function trace(
  src: string, preset: TracePreset, colors: number, smoothing: number, mapping: number[] | null, quantId: number,
  progress?: (stage: string, pct: number) => void,
): Promise<Result & { transparentEdge: number }> {
  const w = getWorker();
  const max = TRACE_PRESETS[preset].o.maxSize;
  const key = `${src.length}:${src.slice(-64)}:${max}`;
  let transparentEdge = 0;
  if (key !== loadedKey) {
    const r = await rasterize(src, max);
    transparentEdge = r.transparentEdge;
    const buf = r.data.data.slice().buffer;
    w.postMessage({ type: "load", width: r.data.width, height: r.data.height, buffer: buf }, [buf]);
    loadedKey = key;
    mapping = null;
  }
  const jobId = ++job;
  const res = await new Promise<Result>((ok, bad) => {
    waiting.set(jobId, { ok, bad, progress });
    w.postMessage({ type: "process", jobId, opts: optsFor(preset, colors, smoothing), mapping, quantId });
  });
  return { ...res, transparentEdge };
}

/** Fresh artwork from an image (data URL). Drops the background automatically. */
export async function makeArtwork(
  src: string, name: string, source: Artwork["source"], preset: TracePreset = "cartoon", colors = 10,
  progress?: (stage: string, pct: number) => void,
): Promise<Artwork> {
  loadedKey = "";
  const first = await trace(src, preset, colors, 1, null, -1, progress);
  const dropBg = first.transparentEdge < 0.5 && first.borderLabel >= 0;
  const mapping = first.palette.map((_, i) => (dropBg && i === first.borderLabel ? -1 : i));
  const res = dropBg ? await trace(src, preset, colors, 1, mapping, first.quantId, progress) : first;
  return {
    name, source, src, width: res.width, height: res.height, preset, colors, smoothing: 1,
    palette: res.palette, borderLabel: res.borderLabel, mapping, layers: res.layers,
    recolor: {}, lift: {}, pieces: [], quantId: res.quantId, dropBg,
  };
}

/** Re-trace after the user changed colours / merges / removals / settings. */
export async function retrace(a: Artwork, change: Partial<Pick<Artwork, "preset" | "colors" | "smoothing" | "mapping" | "dropBg">>, progress?: (s: string, p: number) => void): Promise<Artwork> {
  const next = { ...a, ...change };
  const quantChanged = change.preset !== undefined && change.preset !== a.preset || change.colors !== undefined && change.colors !== a.colors;
  let mapping = quantChanged ? null : next.mapping;
  if (!quantChanged && change.dropBg !== undefined) {
    mapping = next.mapping.map((t, i) => (i === a.borderLabel ? (change.dropBg ? -1 : i) : t));
  }
  let res = await trace(next.src, next.preset, next.colors, next.smoothing, mapping, quantChanged ? -1 : a.quantId, progress);
  if (quantChanged || res.quantId !== a.quantId) {
    // palette was recomputed: rebuild the mapping (background drop is kept)
    mapping = res.palette.map((_, i) => (next.dropBg && i === res.borderLabel ? -1 : i));
    res = await trace(next.src, next.preset, next.colors, next.smoothing, mapping, res.quantId, progress);
    return { ...next, palette: res.palette, borderLabel: res.borderLabel, mapping: mapping!, layers: res.layers, quantId: res.quantId, recolor: {}, lift: {}, pieces: [] };
  }
  return { ...next, mapping: mapping!, palette: res.palette, borderLabel: res.borderLabel, layers: res.layers, quantId: res.quantId };
}


/** Use the same local artwork as the picker. Sharp edges avoid tracing blended
 * pixels as extra filament colours. Padding keeps edge-to-edge fills intact. */
export function twemojiUrl(hexcode: string) {
  const id = hexcode.toLowerCase().replace(/^0+/, "").replaceAll("-fe0f", "");
  return `/twemoji/${id}.svg`;
}

export async function makeTwemoji(hexcode: string, label: string, progress?: (stage: string, pct: number) => void) {
  const response = await fetch(twemojiUrl(hexcode));
  if (!response.ok) throw new Error("Couldn’t load this emoji. Please try again.");
  const svg = await response.text();
  const crisp = svg.replace("<svg ", '<svg width="960" height="960" shape-rendering="crispEdges" ');
  const png = await svgToPng(crisp, 20);
  // The tracer keeps exact flat colours up to this limit, including implicit
  // black fills and any colours produced by overlapping translucent paths.
  const art = await makeArtwork(png, `Twemoji · ${label}`, "emoji", "logo", 8, progress);
  return { ...art, twemoji: hexcode };
}

export async function wordToPng(text: string, family: string, color: string, outline: string): Promise<string> {
  const lines = text.split("\n").slice(0, 4);
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  const px = 220;
  ctx.font = `${px}px "${family}"`;
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + px * 0.8;
  c.width = Math.min(2400, Math.ceil(w)); c.height = Math.ceil(lines.length * px * 1.15 + px * 0.6);
  ctx.font = `${px}px "${family}"`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  lines.forEach((l, i) => {
    const y = px * 0.3 + px * 1.15 * (i + 0.5);
    ctx.lineWidth = px * 0.22; ctx.strokeStyle = outline; ctx.strokeText(l, c.width / 2, y);
    ctx.fillStyle = color; ctx.fillText(l, c.width / 2, y);
  });
  return c.toDataURL("image/png");
}

export async function svgToPng(svgText: string, padding = 0): Promise<string> {
  const url = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = (1000 - 2 * padding) / Math.max(img.naturalWidth || 500, img.naturalHeight || 500);
    const c = document.createElement("canvas");
    const w = Math.round((img.naturalWidth || 500) * k), h = Math.round((img.naturalHeight || 500) * k);
    c.width = w + 2 * padding; c.height = h + 2 * padding;
    c.getContext("2d")!.drawImage(img, padding, padding, w, h);
    return c.toDataURL("image/png");
  } finally { URL.revokeObjectURL(url); }
}

export const fileToDataUrl = (f: Blob) => new Promise<string>((ok, bad) => {
  const r = new FileReader();
  r.onload = () => ok(r.result as string);
  r.onerror = () => bad(r.error);
  r.readAsDataURL(f);
});
