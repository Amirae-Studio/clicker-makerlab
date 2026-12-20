"use client";
import { BASE_TRACE, TRACE_PRESETS, type Artwork, type Swatch, type TracePreset, type TraceOpts, type Tracer } from "./types";
import { vectorizePixels, vtracerOptions } from "./vtracer";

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
  progress?: (stage: string, pct: number) => void,
): Promise<Result & { transparentEdge: number; reloaded: boolean }> {
  const w = getWorker();
  const max = TRACE_PRESETS[preset].o.maxSize;
  const key = `${max}:${src}`;
  const reloaded = key !== loadedKey;
  let transparentEdge = 0;
  if (reloaded) {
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
  return { ...res, transparentEdge, reloaded };
}

function initialMapping(palette: Swatch[], borderLabel: number, dropBg: boolean) {
  return palette.map((_, i) => dropBg && i === borderLabel ? -1 : i);
}

/** Always start from the same source image and resolution for both tracers. */
export async function makeArtwork(
  src: string, name: string, source: Artwork["source"], preset: TracePreset = "cartoon", colors = 10,
  progress?: Progress, engine: Tracer = "custom", smoothing = 1, removeBackground?: boolean,
): Promise<Artwork> {
  let first: Result & { transparentEdge: number };
  if (engine === "vtracer") {
    progress?.("Tracing with VTracer", 0.15);
    const { data, transparentEdge } = await rasterize(src, TRACE_PRESETS[preset].o.maxSize);
    const svg = await vectorizePixels(data, vtracerOptions(preset, optsFor(preset, colors, smoothing)));
    progress?.("Preparing colour regions", 0.82);
    const { readSvg } = await import("./svg");
    const shapes = readSvg(svg, true);
    if (!shapes) throw new Error("Try fewer colours.");
    first = { ...shapes, quantId: -1, transparentEdge };
  } else {
    loadedKey = "";
    first = await trace(src, preset, colors, smoothing, null, -1, progress);
  }
  const dropBg = first.borderLabel >= 0 && first.palette.length > 1 && (removeBackground ?? first.transparentEdge < 0.5);
  const mapping = initialMapping(first.palette, first.borderLabel, dropBg);
  const res = dropBg && engine === "custom" ? await trace(src, preset, colors, smoothing, mapping, first.quantId, progress) : first;
  return {
    name, source, src, engine, width: res.width, height: res.height, preset, colors, smoothing,
    palette: res.palette, borderLabel: res.borderLabel, mapping, layers: res.layers,
    recolor: {}, lift: {}, pieces: [], quantId: res.quantId, dropBg,
  };
}

type Change = Partial<Pick<Artwork, "preset" | "colors" | "smoothing" | "mapping" | "dropBg">> & { engine?: Tracer };

export async function retrace(a: Artwork, change: Change, progress?: Progress): Promise<Artwork> {
  const next = { ...a, ...change };
  if (change.dropBg !== undefined && a.borderLabel >= 0) {
    next.mapping = a.mapping.map((t, i) => i === a.borderLabel ? (change.dropBg ? -1 : i) : t);
  }
  if (change.mapping && a.borderLabel >= 0) next.dropBg = change.mapping[a.borderLabel] === -1;
  if (a.engine === "svg") return { ...next, engine: "svg" };
  const engine = change.engine ?? a.engine ?? "custom";
  const quantChanged = next.preset !== a.preset || next.colors !== a.colors;
  if (engine !== (a.engine ?? "custom") || quantChanged || (engine === "vtracer" && next.smoothing !== a.smoothing)) {
    const traced = await makeArtwork(a.src, a.name, a.source, next.preset, next.colors, progress, engine, next.smoothing, next.dropBg);
    if (engine === "vtracer" && a.engine === engine && !quantChanged &&
        traced.palette.length === a.palette.length && traced.palette.every((c, i) =>
          c.r === a.palette[i].r && c.g === a.palette[i].g && c.b === a.palette[i].b)) {
      return { ...next, layers: traced.layers, palette: traced.palette, borderLabel: traced.borderLabel };
    }
    return { ...a, ...traced };
  }
  if (engine === "vtracer") return next;
  let res = await trace(a.src, a.preset, a.colors, next.smoothing, next.mapping, a.quantId, progress);
  if (res.reloaded || res.quantId !== a.quantId) {
    // A saved project or an undo may have restored a previous worker session.
    res = await trace(a.src, a.preset, a.colors, next.smoothing, next.mapping, res.quantId, progress);
  }
  return { ...next, palette: res.palette, borderLabel: res.borderLabel, layers: res.layers, quantId: res.quantId };
}

export async function makeSvg(text: string, name: string, source: "vector" | "emoji" | "sticker", progress?: Progress, engine: Tracer = "custom"): Promise<Artwork> {
  progress?.("Reading SVG paths", 0.3);
  const { readSvg } = await import("./svg");
  const shapes = readSvg(text);
  if (!shapes) {
    const traced = await makeArtwork(await svgToPng(text), name, source, "logo", 4, progress, engine);
    return { ...traced, svgFallback: true };
  }
  return {
    ...shapes, engine: "svg", name, source, src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(text),
    preset: "logo", colors: shapes.palette.length, smoothing: 0, dropBg: false,
    mapping: initialMapping(shapes.palette, shapes.borderLabel, false),
    recolor: {}, lift: {}, pieces: [], quantId: -1,
  };
}

export async function artworkFromFile(f: File, progress?: Progress, engine: Tracer = "custom") {
  const name = f.name || "pasted";
  if (f.type === "image/svg+xml" || /\.svg$/i.test(name)) return makeSvg(await f.text(), name, "vector", progress, engine);
  return makeArtwork(await fileToDataUrl(f), name, "photo", "cartoon", 4, progress, engine);
}

export function twemojiUrl(hexcode: string) {
  const id = hexcode.toLowerCase().replace(/^0+/, "").replaceAll("-fe0f", "");
  return `/twemoji/${id}.svg`;
}

export async function makeTwemoji(hexcode: string, label: string, progress?: (stage: string, pct: number) => void) {
  const response = await fetch(twemojiUrl(hexcode));
  if (!response.ok) throw new Error("Couldn’t load this emoji. Please try again.");
  const art = await makeSvg(await response.text(), `Twemoji · ${label}`, "emoji", progress);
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
