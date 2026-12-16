import { parse, type Font } from "opentype.js";
import { type Paths, fromSvgPath, union, translate, rotate, bounds } from "./geom";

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
    const glyphs = font.stringToGlyphs(line);
    const xs: number[] = [];
    let x = 0;
    for (let i = 0; i < glyphs.length; i++) {
      xs.push(x);
      const kern = i < glyphs.length - 1 ? font.getKerningValue(glyphs[i], glyphs[i + 1]) : 0;
      x += ((glyphs[i].advanceWidth ?? 0) + kern) * (fs / font.unitsPerEm) + spacing;
    }
    const W = x - spacing;
    const baseY = -li * lineH;
    const R = curve !== 0 ? W / ((curve * Math.PI) / 180) : 0;
    glyphs.forEach((g, i) => {
      const d = g.getPath(0, 0, fs).toPathData(3);
      if (!d) return;
      let p = fromSvgPath(d, (gx, gy) => [gx, -gy], 6);
      if (!p.length) return;
      const adv = (g.advanceWidth ?? 0) * (fs / font.unitsPerEm);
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
