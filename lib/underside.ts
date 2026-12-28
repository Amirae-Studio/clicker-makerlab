import { area, bounds, intersect, offset, roundRect, scale, subtract, transform, union, type Paths } from "./geom";

/** What is coloured around lettering on the underside. */
export type Mark = "none" | "outline" | "label" | "base";

/** One piece of lettering on the underside, centred on 0,0 and not yet mirrored. */
export interface UnderItem {
  text: string;
  letters: Paths;
  size: number;
  /** Coloured letters are filled flush with the base. Otherwise they stay cut in. */
  inlay: boolean; color: string;
  mark: Mark; markColor: string; markSize: number;
  /** Turn, mirror and move the lettering to its spot on the base. */
  place: (p: Paths) => Paths;
}

export interface Ink { kind: "ink" | "mark"; text: string; color: string; paths: Paths }
export interface Underside {
  /** everything cut into the base for the lettering, including what is filled with colour again */
  cut: Paths;
  /** letters that stay open */
  open: Paths;
  inks: Ink[];
  notes: string[];
  warnings: string[];
}

function highlight(letters: Paths, mark: Mark, size: number): Paths {
  // Close small gaps between letters, which would print as loose specks.
  if (mark === "outline") return offset(offset(letters, size + .4), -.4);
  const b = mark === "label" && bounds(letters);
  return b ? roundRect(b.cx, b.cy, b.w + 2 * size, b.h + 2 * size, Math.min(2, size + .4)) : [];
}

const MIN_FIT = .3;

/** Fit the lettering on the flat part of the base and split it by colour, without overlaps. */
export function layoutUnderside(items: UnderItem[], zone: Paths): Underside {
  const out: Underside = { cut: [], open: [], inks: [], notes: [], warnings: [] };
  const placed = items.map(item => {
    const at = (k: number) => {
      const letters = scale(item.letters, k);
      return { letters: item.place(letters), mark: item.place(highlight(letters, item.mark, item.markSize)) };
    };
    const fits = (p: ReturnType<typeof at>) => area(subtract(union(p.letters, p.mark), zone)) < .02;
    let shape = at(1);
    const name = `“${item.text.replace(/\s+/g, " ").trim().slice(0, 16)}”`;
    if (!fits(shape)) {
      let low = MIN_FIT, high = 1;
      if (fits(at(low))) {
        for (let i = 0; i < 7; i++) { const k = (low + high) / 2; if (fits(at(k))) low = k; else high = k; }
        shape = at(low);
        out.notes.push(`Made ${name} smaller (${(item.size * low).toFixed(1)} mm) so it fits on the base.`);
      } else out.warnings.push(`${name} runs off the flat part of the base. Move it towards the middle or shorten it.`);
    }
    return { ...item, letters: intersect(shape.letters, zone), mark: item.mark === "base" ? zone : intersect(shape.mark, zone) };
  });
  const letters = union(placed.flatMap(p => p.letters));
  let taken: Paths = [];
  for (const p of placed) {
    const own = subtract(p.letters, taken);
    taken = union(taken, p.letters);
    if (p.inlay) out.inks.push({ kind: "ink", text: p.text, color: p.color, paths: own });
    else out.open = union(out.open, own);
  }
  // Smaller highlights lie on top of one that covers the whole base.
  let marked = letters;
  for (const p of [...placed].sort((a, b) => area(a.mark) - area(b.mark))) {
    if (!p.mark.length) continue;
    out.inks.push({ kind: "mark", text: p.text, color: p.markColor, paths: subtract(p.mark, marked) });
    marked = union(marked, p.mark);
  }
  out.cut = marked;
  return out;
}

const channels = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) || 0);
const luma = (hex: string) => { const [r, g, b] = channels(hex); return (.299 * r + .587 * g + .114 * b) / 255; };
/** Whether two colours are too close to read one on top of the other. */
export const blends = (a: string, b: string) => Math.hypot(...channels(a).map((c, i) => c - channels(b)[i])) < 60;
export const inkOn = (hex: string) => luma(hex) > .5 ? "#1f2937" : "#fdfcf8";
/** The shadow inside a cut, so an engraving shows in the preview. */
export const shadeOf = (hex: string) => "#" + channels(hex).map(c => Math.round(luma(hex) < .2 ? c + (255 - c) * .35 : c * .5).toString(16).padStart(2, "0")).join("");

/** Mirror about the vertical line x = 0, for reading from below. */
export const fromBelow = (p: Paths, x = 0, y = 0) => transform(p, (px, py) => [x - px, y + py]).map(r => r.slice().reverse());
