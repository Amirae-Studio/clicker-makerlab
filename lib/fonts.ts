import { parse, type Font } from "opentype.js";
import { type Paths, fromSvgPath, union, translate, rotate, bounds } from "./geom";
import { shapePaths, type ShapeId } from "./shapes";

/** Curated picks (all Google Fonts, served as TTF through the Fontsource CDN). Any other family can be typed in. */
export const FONT_GROUPS: { label: string; fonts: string[] }[] = [
  { label: "Cute & round", fonts: ["Fredoka", "Baloo 2", "Nunito", "Quicksand", "Comfortaa", "Varela Round", "Chewy", "Sniglet", "Mochiy Pop One", "Gluten"] },
  { label: "Bold display", fonts: ["Lilita One", "Bungee", "Titan One", "Luckiest Guy", "Bowlby One", "Rubik Mono One", "Anton", "Bebas Neue", "Black Ops One", "Righteous"] },
  { label: "Script", fonts: ["Pacifico", "Lobster", "Dancing Script", "Great Vibes", "Satisfy", "Cookie", "Kaushan Script", "Sacramento", "Yellowtail", "Courgette"] },
  { label: "Playful", fonts: ["Bangers", "Creepster", "Monoton", "Press Start 2P", "Fascinate", "Rubik Bubbles", "Bubblegum Sans", "Henny Penny", "Shrikhand", "Modak"] },
  { label: "Clean", fonts: ["Poppins", "Montserrat", "Inter", "Roboto", "Outfit", "DM Sans", "Space Grotesk", "Raleway", "Work Sans", "Lexend"] },
  { label: "Serif", fonts: ["Playfair Display", "Abril Fatface", "DM Serif Display", "Cinzel", "Lora", "Merriweather", "Bodoni Moda", "Alfa Slab One", "Rozha One", "Yeseva One"] },
  { label: "Indic", fonts: ["Noto Sans Tamil", "Mukta Malar", "Catamaran", "Baloo Thambi 2", "Hind Madurai", "Kavivanar"] },
];
export const ALL_FONTS = FONT_GROUPS.flatMap((g) => g.fonts);

const slug = (family: string) => family.trim().toLowerCase().replace(/\s+/g, "-");
const fontUrl = (family: string, subset = "latin") => `https://cdn.jsdelivr.net/fontsource/fonts/${slug(family)}@latest/${subset}-400-normal.ttf`;
const subsetFor = (family: string) => (/tamil|malar|thambi|madurai|kavivanar|catamaran/i.test(family) ? "tamil" : "latin");

const fonts = new Map<string, Promise<Font>>();
const ready = new Map<string, Font>();
const cssLoaded = new Set<string>();

/** Load a family (cached). Also registers it for CSS so previews use the same face. */
export function loadFont(family: string): Promise<Font> {
  let p = fonts.get(family);
  if (!p) {
    const sub = subsetFor(family);
    p = fetch(fontUrl(family, sub))
      .then((r) => { if (!r.ok) throw new Error(`Font "${family}" not found`); return r.arrayBuffer(); })
      .then((buf) => {
        const f = parse(buf);
        ready.set(family, f);
        if (!cssLoaded.has(family) && typeof document !== "undefined" && typeof FontFace !== "undefined") {
          cssLoaded.add(family);
          const face = new FontFace(family, buf.slice(0));
          face.load().then((ff) => document.fonts.add(ff)).catch(() => {});
        }
        return f;
      });
    p.catch(() => fonts.delete(family));
    fonts.set(family, p);
  }
  return p;
}
export const fontNow = (family: string) => ready.get(family) ?? null;

/** Make the family usable in CSS (for the font picker previews). */
export function previewFont(family: string) {
  if (cssLoaded.has(family) || typeof FontFace === "undefined") return;
  cssLoaded.add(family);
  const face = new FontFace(family, `url(${fontUrl(family, subsetFor(family))})`);
  face.load().then((ff) => document.fonts.add(ff)).catch(() => cssLoaded.delete(family));
}

const cache = new Map<string, Paths>();

/** Symbols people type that hardly any font has. */
const SYMBOLS: Record<string, ShapeId> = { "♥": "heart", "❤": "heart", "♡": "heart", "★": "star", "⭐": "star", "☆": "star" };
const symbolFor = (font: Font, ch: string) => (font.charToGlyphIndex(ch) ? undefined : SYMBOLS[ch]);
const typed = (text: string) => text.replace(/[\uFE0E\uFE0F]/g, "");

/** Characters that neither the font nor our own symbols can draw. */
export const missingChars = (font: Font, text: string) =>
  [...new Set(typed(text))].filter((ch) => /\S/.test(ch) && !font.charToGlyphIndex(ch) && !SYMBOLS[ch]);

type Drawn = { paths: Paths; adv: number; kern: number };
/** One line as drawn letters. Characters nobody can draw are left out, instead of printing as an empty box. */
function drawLine(font: Font, line: string, size: number, fs: number): Drawn[] {
  const k = fs / font.unitsPerEm, out: Drawn[] = [];
  const runs: { text: string; symbol?: ShapeId }[] = [];
  for (const ch of typed(line)) {
    const symbol = symbolFor(font, ch), last = runs.at(-1);
    if (symbol || !last || last.symbol) runs.push({ text: ch, symbol }); else last.text += ch;
  }
  for (const { text, symbol } of runs) {
    if (symbol) {
      const p = shapePaths(symbol, size, { sides: 5, points: 5, pinch: 0.5, round: 0.2, stretch: 1, seed: 1 }), w = bounds(p)?.w ?? size;
      const adv = w + size * 0.2;
      out.push({ paths: translate(p, adv / 2, size / 2), adv, kern: 0 });
      continue;
    }
    if (/^\s+$/.test(text) && !font.charToGlyphIndex(" ")) { out.push({ paths: [], adv: fs * 0.3 * text.length, kern: 0 }); continue; }
    const glyphs = font.stringToGlyphs(text).filter((g) => g.index !== 0);
    glyphs.forEach((g, i) => out.push({
      paths: fromSvgPath(g.getPath(0, 0, fs).toPathData(3), (gx, gy) => [gx, -gy], 6),
      adv: (g.advanceWidth ?? 0) * k,
      kern: i < glyphs.length - 1 ? font.getKerningValue(g, glyphs[i + 1]) * k : 0,
    }));
  }
  return out;
}

/**
 * Text -> polygons in mm, centred on 0,0. `size` is the cap height.
 * Glyphs are filled one by one (even-odd) and then merged, so joined
 * script letters don't punch holes where they overlap.
 */
export function textPaths(font: Font, family: string, text: string, size: number, spacing = 0, curve = 0): Paths {
  const key = [family, text, size.toFixed(2), spacing.toFixed(2), curve.toFixed(1)].join("|");
  const hit = cache.get(key);
  if (hit) return hit;
  const capH = (font.tables.os2?.sCapHeight || font.unitsPerEm * 0.7) / font.unitsPerEm;
  const fs = size / capH;
  const lines = text.split("\n");
  const lineH = fs * 1.15;
  let all: Paths = [];
  lines.forEach((line, li) => {
    const glyphs = drawLine(font, line, size, fs);
    const xs: number[] = [];
    let x = 0;
    for (const g of glyphs) {
      xs.push(x);
      x += g.adv + g.kern + spacing;
    }
    const W = x - spacing;
    const baseY = -li * lineH;
    const R = curve !== 0 ? W / ((curve * Math.PI) / 180) : 0;
    glyphs.forEach((g, i) => {
      let p = g.paths;
      if (!p.length) return;
      const adv = g.adv;
      if (R) {
        const cx = xs[i] + adv / 2 - W / 2, th = cx / R;
        p = translate(p, -adv / 2, 0);
        p = rotate(p, (-th * 180) / Math.PI);
        p = translate(p, R * Math.sin(th), R * Math.cos(th) - R + baseY);
      } else p = translate(p, xs[i] - W / 2, baseY);
      all = all.concat(p);
    });
  });
  let out = union(all);
  const b = bounds(out);
  if (b) out = translate(out, -b.cx, -b.cy);
  if (cache.size > 300) cache.clear();
  cache.set(key, out);
  return out;
}
