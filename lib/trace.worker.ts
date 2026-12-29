/// <reference lib="webworker" />
// Runs the image-to-svg engine (github:Amethesh/image-to-svg) off the main thread.
import "image-to-svg/js/tracer.js";
import { removeShadows } from "./shadows";

interface Engine {
  load(w: number, h: number, data: Uint8ClampedArray): void;
  process(opts: object, mapping: number[] | null, quantId: number, progress: (stage: string, pct: number) => void): unknown;
}
const g = self as unknown as { VectorEngine: new () => Engine };
const engine = new g.VectorEngine();

self.onmessage = (e: MessageEvent) => {
  const m = e.data;
  if (m.type === "load") {
    const pixels = new Uint8ClampedArray(m.buffer);
    if (m.removeShadows) removeShadows(pixels, m.width, m.height);
    engine.load(m.width, m.height, pixels);
    return;
  }
  if (m.type === "process") {
    try {
      const result = engine.process(m.opts, m.mapping, m.quantId, (stage, pct) => {
        self.postMessage({ type: "progress", jobId: m.jobId, stage, pct });
      });
      self.postMessage({ type: "result", jobId: m.jobId, result });
    } catch (err) {
      self.postMessage({ type: "error", jobId: m.jobId, message: String((err as Error)?.message ?? err) });
    }
  }
};
