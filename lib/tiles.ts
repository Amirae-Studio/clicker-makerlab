import type { TileSampler } from "./shell";
import type { Artwork } from "./types";
import { loadFont } from "./fonts";
import { visibleLayers } from "./colors";

/**
 * Custom wall patterns. Any picture becomes a repeating height tile:
 * dark, solid pixels stand out from the wall, light or see-through ones stay flat.
 */
export async function tileFromSrc(src: string, invert: boolean): Promise<TileSampler | null> {
  if (!src) return null;
  // works on the page and in the build worker
  const img = await createImageBitmap(await (await fetch(src)).blob());
  const aspect = img.height / Math.max(1, img.width);
  // fine enough for the most detailed mesh: about 4 pixels per mesh point at the smallest tile
  const W = 256, H = Math.max(32, Math.min(768, Math.round(W * aspect)));
  const c = new OffscreenCanvas(W, H);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.filter = "blur(1.2px)";
  ctx.drawImage(img, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data;
  const h = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const a = px[i * 4 + 3] / 255;
    const lum = (0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]) / 255;
    const v = a * (1 - lum);
    h[i] = invert ? 1 - v : v;
  }
  const at = (x: number, y: number) => h[((y + H) % H) * W + ((x + W) % W)];
  const f = ((u: number, v: number) => {
    // v = 0 is the bottom of the wall, the top row of the picture is the top of the tile
    const x = u * W - 0.5, y = (1 - v) * H - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    return at(x0, y0) * (1 - fx) * (1 - fy) + at(x0 + 1, y0) * fx * (1 - fy) + at(x0, y0 + 1) * (1 - fx) * fy + at(x0 + 1, y0 + 1) * fx * fy;
  }) as TileSampler;
  f.aspect = aspect;
  return f;
}

/** A word (or emoji/symbol) drawn as a dark tile with a little breathing room. */
export async function wordTileSrc(word: string, font: string): Promise<string> {
  try { await loadFont(font); await document.fonts.ready; } catch { /* fall back to the default font */ }
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  const px = 96;
  ctx.font = `${px}px "${font}"`;
  const w = Math.max(px * 0.6, ctx.measureText(word || "♥").width);
  c.width = Math.ceil(w + px * 0.5); c.height = Math.ceil(px * 1.45);
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.font = `${px}px "${font}"`;
  ctx.fillStyle = "#000"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(word || "♥", c.width / 2, c.height / 2 + px * 0.04);
  return c.toDataURL("image/png");
}

/** The artwork's outline as a tile (every kept colour counts as raised). */
export function artTileSrc(art: Artwork): string {
  const c = document.createElement("canvas");
  const k = 200 / Math.max(art.width, art.height);
  const pad = 0.14;
  c.width = Math.ceil(art.width * k * (1 + pad * 2)); c.height = Math.ceil(art.height * k * (1 + pad * 2));
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(art.width * k * pad, art.height * k * pad);
  ctx.scale(k, k);
  ctx.fillStyle = "#000";
  for (const layer of visibleLayers(art)) ctx.fill(new Path2D(layer.d), "evenodd");
  return c.toDataURL("image/png");
}
