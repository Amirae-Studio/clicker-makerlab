import { CLASSIC_COCOA, CLASSIC_COFFEE, isDrink, pourDrink } from "./drinks";
import { bakePuff, isPuff, PUFF_LOOKS, CUPCAKES, bakeCupcake, FLOWER_POTS, FLOWERS, flowerPreset, isFlower, CACTI, CACTUS_FLOWERS, CACTUS_POTS, cactusPreset, isPlant, POTS, PLANTS, GLAZES, BURGERS, COLLECTIBLES, CREAM_COLORS, DRIZZLE_COLORS, ICE_CREAMS, JAMS, isBurger, isCollectible, isIceCream, DEFAULT_SCULPT, type SculptOptions, SCOOPS, STARTERS, STARTER_IDS, type Starter } from "./starters";
import type { ShapeId } from "./shapes";
import type { Texture } from "./shell";
import type { Mark } from "./underside";

/** Engine settings passed to image-to-svg. */
export interface TraceOpts {
  colors: number; blur: number; minArea: number; antialias: boolean; aaRadius: number;
  mode: "curves" | "lines" | "pixel"; tolerance: number; cornerAngle: number; smoothing: number;
  precision: number; alphaThreshold: number; stacking: "stacked" | "cutout"; seed: number;
}
export type TracePreset = "cartoon" | "logo" | "photo" | "poster" | "ink" | "lowpoly" | "pixel";
export const TRACE_PRESETS: Record<TracePreset, { label: string; o: Partial<TraceOpts> & { maxSize: number } }> = {
  cartoon: { label: "Cartoon", o: { antialias: true, colors: 10, blur: 0, minArea: 14, maxSize: 900, mode: "curves", tolerance: 1, cornerAngle: 70, smoothing: 1 } },
  logo: { label: "Logo", o: { antialias: true, colors: 6, blur: 0, minArea: 18, maxSize: 1000, mode: "curves", tolerance: 0.8, cornerAngle: 60, smoothing: 1 } },
  photo: { label: "Photo", o: { antialias: true, colors: 14, blur: 1, minArea: 30, maxSize: 700, mode: "curves", tolerance: 1.5, cornerAngle: 100, smoothing: 2 } },
  poster: { label: "Poster", o: { antialias: true, colors: 5, blur: 2, minArea: 40, maxSize: 800, mode: "curves", tolerance: 1.6, cornerAngle: 80, smoothing: 2 } },
  ink: { label: "Ink", o: { antialias: true, colors: 2, blur: 0, minArea: 10, maxSize: 1000, mode: "curves", tolerance: 0.7, cornerAngle: 60, smoothing: 1 } },
  lowpoly: { label: "Low-poly", o: { antialias: true, colors: 8, blur: 1, minArea: 40, maxSize: 700, mode: "lines", tolerance: 3, cornerAngle: 60, smoothing: 1 } },
  pixel: { label: "Pixel", o: { antialias: false, colors: 16, blur: 0, minArea: 0, maxSize: 160, mode: "pixel" } },
};
export const BASE_TRACE: TraceOpts = {
  colors: 10, blur: 0, minArea: 14, antialias: true, aaRadius: 1, mode: "curves", tolerance: 1, cornerAngle: 70,
  smoothing: 1, precision: 2, alphaThreshold: 128, stacking: "stacked", seed: 7,
};

export interface Swatch { r: number; g: number; b: number; count: number }
export interface PieceEdit { idx: number; x: number; y: number; color?: string; lift?: number; hide?: boolean }

export interface Artwork {
  name: string;
  source: "photo" | "vector" | "emoji" | "wordart" | "sticker";
  twemoji?: string;       // Unicode hex sequence, absent for older font-rendered emoji
  src: string;            // original image data URL
  /** "svg" keeps the original paths. Absent in older projects, which were traced. See isCutout for retired values. */
  engine?: "custom" | "svg";
  svgFallback?: boolean;
  width: number; height: number;
  preset: TracePreset;
  colors: number;          // requested colour count
  smoothing: number;
  /** shadows and shading were evened out before tracing */
  removeShadows?: boolean;
  palette: Swatch[];
  borderLabel: number;
  mapping: number[];       // palette index -> target index, -1 removed
  /** Traced layers are stacked. SVGs keep one cutout per original colour. */
  layers: { idx: number; d: string }[];
  recolor: Record<number, string>;
  lift: Record<number, number>; // per colour extra height (mm)
  /** edits to single pieces: a point inside the piece (in the traced picture's units) and what changed */
  pieces?: PieceEdit[];
  quantId: number;
  dropBg: boolean;
}

export interface TextItem {
  id: string; text: string; font: string; color: string;
  size: number; x: number; y: number; rot: number;
  height: number; spacing: number;
  halo: number; haloColor: string;
  surface: "lid" | "underside";
  curve: number; // arc bend in degrees (0 = straight)
  /** underside only: fill the letters with their colour, and what to colour around them (`haloColor`, `halo` mm wide) */
  inlay?: boolean; mark?: Mark;
}

export type Mechanism = "dome" | "stem";
export type ReliefStyle = "flat" | "steps" | "pop" | "inlay";

export interface Design {
  starter: Starter | null;
  sculpt: SculptOptions;
  shape: {
    id: ShapeId; size: number; lock: boolean; border: number; smooth: number;
    sides: number; points: number; pinch: number; round: number; stretch: number; seed: number;
    artScale: number; artX: number; artY: number; artRot: number;
  };
  texts: TextItem[];
  shell: {
    texture: Texture; depth: number; period: number; twist: number; wall: number; extra: number;
    /** rounding of the shell's top and bottom edge (mm) */
    soft: number; softBottom: number;
    fill: boolean;
    /** put the pattern on the whole wall, or only this many rows of it along one edge */
    cover: "full" | "top" | "bottom"; coverRows: number;
    /** custom pattern tile (data URL) used when texture = "custom" */
    /** mesh detail for wall patterns, 1 (light) .. 5 (finest) */
    detail: number;
    custom: { src: string; kind: "image" | "art" | "word"; word: string; font: string; invert: boolean; rows: number;
      /** place the tile at random spots instead of a lined-up grid */
      scatter: boolean; amount: number; spin: number; sizeMix: number; seed: number;
      /** lined up: mm between tiles, and every other column (or row) shifted by this share of a tile */
      gap: number; offset: number; shift: "cols" | "rows" };
  };
  colors: { extra: string; shell: string; lid: string; charm: string; cap: string; stem: string; plate: string; detail: string; accent: string; cream: string; trim: string; wafer: string; leaf: string; sprinkle: string };
  relief: { style: ReliefStyle; height: number; step: number; lid: number; edgeLid: number; stemPad: boolean; bevel: number; inset: number;
    /** the picture's main colour becomes the button top itself (hug shapes only) */
    base: boolean };
  mech: { kind: Mechanism; auto: boolean; x: number; y: number };
  charm: { on: boolean; angle: number; ring: number; hole: number; thick: number; lift: number };
  under: { text: string; font: string; size: number; depth: number; feet: boolean; floor: number;
    /** letters filled with their own colour instead of left cut in */
    inlay: boolean; color: string;
    /** a colour around the letters, reaching markSize mm past them */
    mark: Mark; markColor: string; markSize: number;
    /** position as seen from below, from the middle of the switch */
    x: number; y: number; rot: number; spacing: number; curve: number };
  fit: { mxClearance: boolean; travel: number; seat: number; skirtGap: number; sockScale: number; capScale: number; fuse: boolean; guide: boolean; guideWall: number; guideDepth: number; autoGrow: boolean; preset: "snug" | "standard" | "loose" | "custom" };
  bed: string;
}

export const uid = () => Math.random().toString(36).slice(2, 9);

/** The most rows a lining along the top or bottom edge can have. */
export const MAX_COVER_ROWS = 6;

export const DEFAULT_DESIGN: Design = {
  starter: null, sculpt: DEFAULT_SCULPT,
  shape: { id: "traced", size: 42, lock: false, border: 1.2, smooth: 2, sides: 6, points: 5, pinch: 0.55, round: 0.4, stretch: 1, seed: 1, artScale: 1, artX: 0, artY: 0, artRot: 0 },
  texts: [],
  shell: {
    texture: "smooth", depth: 0.8, period: 4, twist: 1, wall: 2.2, extra: 0, soft: 0.8, softBottom: 0.8, fill: false, detail: 2, cover: "full", coverRows: 1,
    custom: { src: "", kind: "word", word: "♥", font: "Fredoka", invert: false, rows: 0, scatter: false, amount: 0.5, spin: 180, sizeMix: 0.3, seed: 1, gap: 0, offset: 0, shift: "cols" },
  },
  colors: { extra: "#ffc651", shell: "#fdfcf8", lid: "#fdfcf8", charm: "#fbbf24", cap: "#fdfcf8", stem: "#fdfcf8", plate: "auto", detail: "#302132", accent: "#ff8093", cream: "#fffaf1", trim: "#bd5a25", wafer: "#e5b063", leaf: "#5a9a46", sprinkle: "#ffd43b" },
  relief: { style: "steps", height: 0.6, step: 0.3, lid: 3, edgeLid: 6.83, stemPad: true, bevel: 0.6, inset: 0, base: true },
  mech: { kind: "stem", auto: true, x: 0, y: 0 },
  charm: { on: false, angle: 35, ring: 5, hole: 2.4, thick: 4, lift: 1 },
  under: { text: "", font: "Fredoka", size: 6, depth: 0.6, feet: false, floor: 2,
    inlay: false, color: "#1f2937", mark: "none", markColor: "#fbbf24", markSize: 1.2, x: 0, y: 0, rot: 0, spacing: 0.3, curve: 0 },
  fit: { mxClearance: false, travel: 4.6, seat: 0.4, skirtGap: 0.5, sockScale: 1, capScale: 1, fuse: true, guide: true, guideWall: 1.6, guideDepth: 3, autoGrow: true, preset: "standard" },
  bed: "a1",
};

export const BEDS: { id: string; label: string; w: number; d: number }[] = [
  { id: "a1", label: "Bambu A1 · P1 · X1", w: 256, d: 256 },
  { id: "a1mini", label: "Bambu A1 mini", w: 180, d: 180 },
  { id: "h2d", label: "Bambu H2D", w: 325, d: 320 },
  { id: "mk4", label: "Prusa MK4 / Core One", w: 250, d: 210 },
  { id: "mini", label: "Prusa MINI", w: 180, d: 180 },
  { id: "ender", label: "Ender 3 / K1", w: 220, d: 220 },
];

export const SWATCHES = [
  "#fdfcf8", "#f5f0e6", "#fde68a", "#fbbf24", "#fb923c", "#ef4444", "#f472b6", "#fbcfe8",
  "#c4b5fd", "#8b5cf6", "#93c5fd", "#3b82f6", "#99f6e4", "#10b981", "#a3e635", "#7c4a2d",
  "#a8a29e", "#57534e", "#1f2937", "#0b0b0f",
];

/** The "Fitted" clicker type: the shell wraps around the picture. "Raised" has the inner wall instead. */
export function edgePicture(d: Design) {
  return !d.starter && d.shape.id === "traced" && !d.fit.guide;
}

/** Load a saved design, filling any settings it predates. */
export function migrateDesign(j: Partial<Design> | undefined): Design {
  const d = { ...DEFAULT_DESIGN, relief: { ...DEFAULT_DESIGN.relief }, sculpt: { ...DEFAULT_SCULPT } } as Design;
  if (!j) return d;
  for (const k of Object.keys(DEFAULT_DESIGN) as (keyof Design)[]) {
    const v = (j as Record<string, unknown>)[k];
    if (v === undefined) continue;
    const base = DEFAULT_DESIGN[k];
    (d as unknown as Record<string, unknown>)[k] = base && typeof base === "object" && !Array.isArray(base) ? { ...base, ...(v as object) } : v;
  }
  if (d.starter && !STARTER_IDS.includes(d.starter)) d.starter = null;
  d.relief.edgeLid = Math.min(10, Math.max(6.8, d.relief.edgeLid));
  if (!Object.hasOwn(CACTI, d.sculpt.cactus)) d.sculpt.cactus = DEFAULT_SCULPT.cactus;
  if (!CACTUS_FLOWERS.includes(d.sculpt.cactusFlower)) d.sculpt.cactusFlower = DEFAULT_SCULPT.cactusFlower;
  d.sculpt.flowerSize = Math.max(70, Math.min(130, d.sculpt.flowerSize));
  d.sculpt.ribTwist = Math.max(-45, Math.min(45, d.sculpt.ribTwist));
  // Older projects stored the raised flower-pot badge in the sculpt options.
  if ("heart" in d.sculpt) delete d.sculpt.heart;
  if (isFlower(d.starter)) {
    if (!Number.isInteger(d.sculpt.flowerLook) || !FLOWERS[d.starter][d.sculpt.flowerLook]) d.sculpt.flowerLook = 0;
    d.sculpt.petalCount = Math.round(Math.max(3, Math.min(6, d.sculpt.petalCount)));
  }
  const pots: readonly string[] = d.starter === "cactus" ? CACTUS_POTS : isFlower(d.starter) ? FLOWER_POTS : POTS;
  if (!pots.includes(d.sculpt.pot)) d.sculpt.pot = DEFAULT_SCULPT.pot;
  d.sculpt.plantHeight = Math.max(75, Math.min(125, d.sculpt.plantHeight));
  d.sculpt.bloom = Math.max(0, Math.min(100, d.sculpt.bloom));
  d.sculpt.ribs = Math.round(Math.max(6, Math.min(14, d.sculpt.ribs)));
  d.sculpt.shoots = Math.round(Math.max(1, Math.min(3, d.sculpt.shoots)));
  d.sculpt.bubbles = Math.round(Math.max(0, Math.min(16, d.sculpt.bubbles)));
  d.sculpt.water = Math.max(1, Math.min(4, d.sculpt.water));
  d.sculpt.spots = Math.round(Math.max(0, Math.min(20, d.sculpt.spots)));
  d.sculpt.jimmies = Math.round(Math.max(0, Math.min(60, d.sculpt.jimmies)));
  d.sculpt.seeds = Math.round(Math.max(0, Math.min(48, d.sculpt.seeds)));
  d.sculpt.lean = Math.max(0, Math.min(16, d.sculpt.lean));
  d.sculpt.mallows = Math.round(Math.max(0, Math.min(14, d.sculpt.mallows)));
  d.sculpt.icingHeight = Math.max(70, Math.min(135, d.sculpt.icingHeight));
  d.sculpt.puffHeight = Math.max(60, Math.min(180, d.sculpt.puffHeight));
  d.sculpt.faceSize = Math.max(70, Math.min(130, d.sculpt.faceSize));
  d.sculpt.sprinkles = Math.round(Math.max(0, Math.min(60, d.sculpt.sprinkles)));
  // A macaron used to have sprinkles only, and no choice of topping.
  if (d.starter === "macaron" && !j.sculpt?.garnish) d.sculpt.garnish = d.sculpt.sprinkles ? "Sprinkles" : "None";
  // The three-scoop shape is gone. Its projects open with a single scoop.
  if (!SCOOPS.includes(d.sculpt.scoop)) d.sculpt.scoop = "Scoop";
  d.shell = { ...d.shell, custom: { ...DEFAULT_DESIGN.shell.custom, ...(d.shell.custom ?? {}) } };
  if (!["full", "top", "bottom"].includes(d.shell.cover)) d.shell.cover = "full";
  d.shell.coverRows = Math.round(Math.max(1, Math.min(MAX_COVER_ROWS, d.shell.coverRows))) || 1;
  d.colors = { ...d.colors };
  // Older projects can still carry the accent band and cover skirt, which are gone.
  // A skirted button stood above its shell, so it opens as the raised type.
  const old = d.shell as Partial<Record<"band" | "bandHeight" | "skirt", unknown>>;
  if (old.skirt === true && !d.starter) d.fit = { ...d.fit, guide: true };
  delete old.band; delete old.bandHeight; delete old.skirt;
  delete (d.colors as { band?: string }).band;
  return d;
}

/** Printer tolerance presets for the Fit tab. */
export const FIT_PRESETS: Record<"snug" | "standard" | "loose", { label: string; hint: string; v: Partial<Design["fit"]> }> = {
  snug: { label: "Snug", hint: "Well-tuned printer, tight parts", v: { skirtGap: 0.3, sockScale: 0.99, capScale: 0.99, seat: 0.3 } },
  standard: { label: "Standard", hint: "Works for most printers", v: { skirtGap: 0.5, sockScale: 1, capScale: 1, seat: 0.4 } },
  loose: { label: "Loose", hint: "Parts came out too tight", v: { skirtGap: 0.8, sockScale: 1.015, capScale: 1.015, seat: 0.5 } },
};

// A sculpted lid runs inside the rim for its whole stroke.
export const STARTER_GAP = .4;
/** The layers of a burger or macaron close over each other, so extra room would show. */
export const starterFit = (id: Starter) => id === "burger" || id === "macaron" ? { skirtGap: .3, travel: 4.2 } : { skirtGap: STARTER_GAP, travel: DEFAULT_DESIGN.fit.travel };

export function starterDesign(id: Starter, current = DEFAULT_DESIGN): Design {
  const preset = isDrink(id) ? pourDrink(id === "latte" ? CLASSIC_COFFEE["House latte"] : CLASSIC_COCOA["House cocoa"])
    : id === "cupcake" ? bakeCupcake(CUPCAKES["Cherry swirl"]) : id === "cactus" ? cactusPreset("barrel") : isFlower(id) ? flowerPreset(id)
    : isPuff(id) ? bakePuff(PUFF_LOOKS[id][id === "star" ? "Sunshine" : "Sweet lilac"]) : null;
  const plant = isPlant(id) ? PLANTS[id] : null;
  const { size, shell, lid } = STARTERS[id];
  const d = DEFAULT_DESIGN;
  const wall = id === "cupcake" ? 4.3 : isFlower(id) ? 2.5 : plant ? 4.1 : isDrink(id) ? 3.2 : id === "bunny" ? 4.6 : id === "bun" ? 3 : id === "melted" ? 3.4 : 2.2;
  const character = isCollectible(id) ? COLLECTIBLES[id] : isIceCream(id) ? ICE_CREAMS[id] : isBurger(id) ? BURGERS[id] : null;
  const loop = !plant && !["cupcake", "latte", "cocoa", "panic", "mushroom", "cat"].includes(id);
  return {
    ...d, starter: id, bed: current.bed,
    sculpt: { ...DEFAULT_SCULPT, hat: id === "ghost" ? "Witch" : "None", label: id === "panic" ? "PANIC" : id === "cat" ? "MEOW" : "",
      ...(plant && { pot: plant.pot, bloom: 75 }),
      ...preset?.sculpt,
      ...(id === "icecream" && { face: "None", jimmies: 26 }), ...(id === "melted" && { face: "Shocked" }), ...(id === "burger" && { pickles: true }),
      ...(id === "macaron" && { face: "None", garnish: "Sprinkles" }) },
    shape: { ...d.shape, size },
    colors: {
      ...d.colors, plate: current.colors.plate, shell, lid, charm: shell,
      ...(plant && { leaf: plant.leaf, accent: plant.accent, cream: GLAZES.Ivory }),
      ...preset?.colors,
      ...(character && { trim: character.trim, accent: character.accent, cream: character.cream, extra: character.extra }),
      ...(id === "burger" && { wafer: "#e23b2e", leaf: "#7cc242", sprinkle: "#7cc242" }),
      ...(id === "panic" && { accent: "#ffbf22", detail: "#1c1d24" }),
      ...(id === "egg" && { trim: "#383849" }),
      ...(id === "paw" && { accent: lid }),
      ...(id === "macaron" && { cream: CREAM_COLORS.Vanilla, trim: DRIZZLE_COLORS.White, extra: JAMS.Raspberry, wafer: "#b9853f", accent: JAMS.Raspberry, sprinkle: "#ffd43b", leaf: "#7fc15a" }),
      ...(id === "mushroom" && { cream: "#fff9dc", trim: "#ffc338" }),
      ...(id === "tree" && { detail: "#ffcb36", accent: "#f64247" }),
    },
    shell: { ...d.shell, wall, extra: isFlower(id) ? 7 : plant ? 3 : id === "capybara" ? 6 : 0, soft: id === "cupcake" ? .65 : isDrink(id) ? 1.6 : 1.35,
      softBottom: isDrink(id) ? 2.4 : id === "cupcake" ? .8 : id === "turtle" ? 2 : id === "macaron" ? .4 : id === "egg" || id === "paw" ? 4 : 1.6 },
    charm: { ...d.charm, on: loop, angle: id === "paw" ? -90 : id === "bun" || id === "bunny" || id === "icecream" ? 165 : 90,
      ring: 4.4, lift: id === "icecream" ? 1 : id === "melted" ? .5 : character || id === "macaron" ? .65 : 1 },
    fit: { ...d.fit, mxClearance: !!plant || !!character || isDrink(id) || isPuff(id) || id === "cupcake" || id === "macaron", guide: false, ...starterFit(id) },
  };
}
