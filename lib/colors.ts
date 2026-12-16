import type { Artwork } from "./types";

export const rgbHex = (c: { r: number; g: number; b: number }) => "#" + [c.r, c.g, c.b].map((n) => Math.round(n).toString(16).padStart(2, "0")).join("");
export const colorOf = (a: Artwork, idx: number) => a.recolor[idx] ?? rgbHex(a.palette[idx] ?? { r: 128, g: 128, b: 128 });
