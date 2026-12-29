import { SWATCHES, type Artwork, type Design } from "./types";

/** Whether the layers are separate cutouts instead of a stack where each layer sits on the one below.
 * Saved projects may also name a tracer that no longer exists, and those all saved cutouts. */
export const isCutout = (art: Artwork) => !!art.engine && art.engine !== "custom";

/** Cutouts are disjoint, so merging joins their contours under one fill.
 * Keep original contours in the project so hiding a colour is reversible. */
export function visibleLayers(art: Artwork) {
  if (!isCutout(art)) return art.layers;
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

/** Keep unused artwork colours available alongside the presets, without repeating a filament. */
export interface PickerPalette { filaments: string[]; more: string[]; /** set when only the user's own spools may be used: their names, in order */ names?: string[] }
export function pickerPalette(filaments: string[], art: Artwork | null): PickerPalette {
  const artwork = art ? visibleLayers(art).map(layer => colorOf(art, layer.idx)) : [];
  const more = new Set([...artwork, ...SWATCHES].map(c => c.toLowerCase()));
  for (const c of filaments) more.delete(c.toLowerCase());
  return { filaments, more: [...more] };
}

/** Replace a spool at the source so later rebuilds, saved projects and exports agree. */
export function replaceFilament(design: Design, art: Artwork | null, from: string, to: string) {
  const source = from.toLowerCase(), target = to.toLowerCase();
  if (source === target) return { design, art };
  const replace = (c: string) => c.toLowerCase() === source ? target : c;

  const colors = { ...design.colors };
  for (const key of Object.keys(colors) as (keyof Design["colors"])[]) {
    if (key !== "plate" && key !== "stem") colors[key] = replace(colors[key]);
  }
  const texts = design.texts.map(t => ({ ...t, color: replace(t.color), haloColor: replace(t.haloColor) }));
  const next = { ...design, colors, texts };
  if (!art) return { design: next, art };

  // Keep the original trace and layer mapping intact, including colours already overridden.
  const recolor = { ...art.recolor };
  art.palette.forEach((swatch, i) => {
    if (colorOf(art, i).toLowerCase() !== source) return;
    if (rgbHex(swatch) === target) delete recolor[i];
    else recolor[i] = target;
  });
  const pieces = art.pieces?.map(piece => piece.color?.toLowerCase() === source
    ? { ...piece, color: target } : piece);
  return { design: next, art: { ...art, recolor, pieces } };
}
