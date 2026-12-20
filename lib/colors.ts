import type { Artwork } from "./types";

/** Cutouts are disjoint, so merging joins their contours under one fill.
 * Keep original contours in the project so hiding a colour is reversible. */
export function visibleLayers(art: Artwork) {
  if (art.engine !== "svg" && art.engine !== "vtracer") return art.layers;
  const groups = new Map<number, string>();
  for (const layer of art.layers) {
    const idx = art.mapping[layer.idx];
    if (idx < 0 || art.mapping[idx] === -1) continue;
    groups.set(idx, (groups.get(idx) ?? "") + layer.d);
  }
  return Array.from(groups, ([idx, d]) => ({ idx, d }));
}

export const rgbHex = (c: { r: number; g: number; b: number }) => "#" + [c.r, c.g, c.b].map((n) => Math.round(n).toString(16).padStart(2, "0")).join("");
export const colorOf = (a: Artwork, idx: number) => a.recolor[idx] ?? rgbHex(a.palette[idx] ?? { r: 128, g: 128, b: 128 });
