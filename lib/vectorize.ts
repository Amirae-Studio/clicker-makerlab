"use client";
import { BASE_TRACE, TRACE_PRESETS, type Artwork, type Swatch, type TracePreset, type TraceOpts } from "./types";
import { isCutout } from "./colors";
import { asset, loadPack, MAKERLAB_BUILD } from "./assets";

type Progress = (stage: string, pct: number) => void;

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
export async function rasterize(src: string, maxSize: number): Promise<{ data: ImageData; transparentEdge: number }> {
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
  return { data, transparentEdge: clear / tot };
}

export function optsFor(preset: TracePreset, colors: number, smoothing: number): TraceOpts {
  const p = TRACE_PRESETS[preset].o;
  return { ...BASE_TRACE, ...p, colors, smoothing, stacking: "stacked" } as TraceOpts;
}

/** Run (or re-run) the tracer. The engine keeps its quantisation between calls, so recolour/merge passes are quick. */
export async function trace(
  src: string, preset: TracePreset, colors: number, smoothing: number, mapping: number[] | null, quantId: number,
  removeShadows: boolean, progress?: (stage: string, pct: number) => void,
): Promise<Result & { transparentEdge: number; reloaded: boolean }> {
  const w = getWorker();
  const max = TRACE_PRESETS[preset].o.maxSize;
  const key = `${max}:${removeShadows}:${src}`;
  const reloaded = key !== loadedKey;
  let transparentEdge = 0;
  if (reloaded) {
    const r = await rasterize(src, max);
    transparentEdge = r.transparentEdge;
    const buf = r.data.data.slice().buffer;
    w.postMessage({ type: "load", width: r.data.width, height: r.data.height, buffer: buf, removeShadows }, [buf]);
    loadedKey = key;
    mapping = null;
  }
  const jobId = ++job;
  const res = await new Promise<Result>((ok, bad) => {
    waiting.set(jobId, { ok, bad, progress });
    w.postMessage({ type: "process", jobId, opts: optsFor(preset, colors, smoothing), mapping, quantId });
  });
  return { ...res, transparentEdge, reloaded };
}

function initialMapping(palette: Swatch[]) {
  return palette.map((_, i) => i);
}

export async function makeArtwork(
  src: string, name: string, source: Artwork["source"], preset: TracePreset = "cartoon", colors = 10,
  progress?: Progress, smoothing = 1, removeBackground?: boolean, removeShadows = false,
): Promise<Artwork> {
  loadedKey = "";
  const res = await trace(src, preset, colors, smoothing, null, -1, removeShadows, progress);
  // The background colour stays in the trace: only its pieces that touch the picture's edge are dropped
  // (in artInMm), so the same colour inside the picture, like the white of an eye, is kept.
  const dropBg = res.borderLabel >= 0 && res.palette.length > 1 && (removeBackground ?? res.transparentEdge < 0.5);
  return {
    name, source, src, engine: "custom", width: res.width, height: res.height, preset, colors, smoothing, removeShadows,
    palette: res.palette, borderLabel: res.borderLabel, mapping: initialMapping(res.palette), layers: res.layers,
    recolor: {}, lift: {}, pieces: [], quantId: res.quantId, dropBg,
  };
}

type Change = Partial<Pick<Artwork, "preset" | "colors" | "smoothing" | "removeShadows" | "mapping" | "dropBg">>;

export async function retrace(a: Artwork, change: Change, progress?: Progress): Promise<Artwork> {
  const next = { ...a, ...change };
  // older projects removed the whole background colour; bring it back, the edge pieces are dropped by shape now
  if (change.dropBg !== undefined && a.borderLabel >= 0 && a.mapping[a.borderLabel] === -1) {
    next.mapping = a.mapping.map((t, i) => (i === a.borderLabel ? i : t));
  }
  if (a.engine === "svg") return { ...next, engine: "svg" };
  const removeShadows = !!next.removeShadows;
  const cutout = isCutout(a);
  if (next.preset !== a.preset || next.colors !== a.colors || removeShadows !== !!a.removeShadows ||
      (cutout && next.smoothing !== a.smoothing)) {
    return { ...a, ...await makeArtwork(a.src, a.name, a.source, next.preset, next.colors, progress, next.smoothing, next.dropBg, removeShadows) };
  }
  if (cutout) return next; // each colour is its own shape already, so hiding or merging needs no new trace
  let res = await trace(a.src, a.preset, a.colors, next.smoothing, next.mapping, a.quantId, removeShadows, progress);
  if (res.reloaded || res.quantId !== a.quantId) {
    // A saved project or an undo may have restored a previous worker session.
    res = await trace(a.src, a.preset, a.colors, next.smoothing, next.mapping, res.quantId, removeShadows, progress);
  }
  return { ...next, palette: res.palette, borderLabel: res.borderLabel, layers: res.layers, quantId: res.quantId };
}

export async function makeSvg(text: string, name: string, source: "vector" | "emoji", progress?: Progress): Promise<Artwork> {
  progress?.("Reading SVG paths", 0.3);
  const { readSvg } = await import("./svg");
  const shapes = readSvg(text);
  if (!shapes) {
    const traced = await makeArtwork(await svgToPng(text), name, source, "logo", 4, progress);
    return { ...traced, svgFallback: true };
  }
  return {
    ...shapes, engine: "svg", name, source, src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(text),
    preset: "logo", colors: shapes.palette.length, smoothing: 0, dropBg: false,
    mapping: initialMapping(shapes.palette),
    recolor: {}, lift: {}, pieces: [], quantId: -1,
  };
}

export async function artworkFromFile(f: File, progress?: Progress) {
  const name = f.name || "pasted";
  if (f.type === "image/svg+xml" || /\.svg$/i.test(name)) return makeSvg(await f.text(), name, "vector", progress);
  return makeArtwork(await fileToDataUrl(f), name, "photo", "cartoon", 4, progress);
}

const twemojiId = (hexcode: string) => hexcode.toLowerCase().replace(/^0+/, "").replaceAll("-fe0f", "");
export const twemojiUrl = (hexcode: string) => asset(`/twemoji/${twemojiId(hexcode)}.svg`);

/** The MakerLab build ships every emoji in one pack instead of thousands of files. */
let emojiPack: Promise<Record<string, string>> | undefined;
export function loadTwemojiPack() {
  emojiPack ??= loadPack<Record<string, string>>("emoji").catch((error) => { emojiPack = undefined; throw error; });
  return emojiPack;
}
export function twemojiFromPack(pack: Record<string, string>, hexcode: string) {
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(pack[twemojiId(hexcode)] ?? "");
}

async function twemojiSvg(hexcode: string) {
  if (MAKERLAB_BUILD) return (await loadTwemojiPack().catch(() => null))?.[twemojiId(hexcode)];
  const response = await fetch(twemojiUrl(hexcode));
  return response.ok ? response.text() : undefined;
}

export async function makeTwemoji(hexcode: string, label: string, progress?: (stage: string, pct: number) => void) {
  const svg = await twemojiSvg(hexcode);
  if (!svg) throw new Error("Couldn’t load this emoji. Please try again.");
  const art = await makeSvg(svg, `Twemoji · ${label}`, "emoji", progress);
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
