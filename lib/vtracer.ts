import type { Options } from "@visioncortex/vtracer";
import type { TraceOpts, TracePreset } from "./types";

export function vtracerOptions(preset: TracePreset, opts: TraceOpts): Options {
  const curves = opts.mode === "curves";
  return {
    preset: preset === "photo" ? "photo" : "poster",
    hierarchical: "cutout",
    mode: curves ? "spline" : opts.mode === "lines" ? "polygon" : "pixel",
    maxColors: opts.colors,
    filterSpeckle: Math.round(Math.sqrt(opts.minArea)),
    cornerThreshold: opts.cornerAngle,
    simplify: curves ? opts.tolerance * opts.smoothing : 0,
    pathPrecision: 3,
  };
}

/** Isolate WASM memory per run. The editor caches the last comparison. */
export async function vectorizePixels(data: ImageData, options: Options) {
  const worker = new Worker("/vtracer/worker.js", { type: "module" });
  const rgba = new Uint8Array(data.data.buffer);
  try {
    return await new Promise<string>((resolve, reject) => {
      worker.onerror = () => reject(new Error("Couldn’t start VTracer. Try reloading the editor."));
      worker.onmessage = ({ data }) => data.error ? reject(new Error(data.error)) : resolve(data.svg);
      worker.postMessage({ rgba, width: data.width, height: data.height, options }, [rgba.buffer]);
    });
  } finally {
    worker.terminate();
  }
}
