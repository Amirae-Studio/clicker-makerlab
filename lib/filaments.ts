/**
 * "Only my filaments": every colour a design asks for is printed with the spools the user owns.
 * A thin layer of one filament over another gives shades in between (yellow over black is a dark
 * yellow, yellow over white a pale one), the way HueForge prints do.
 */
export interface Spool { id: string; name: string; hex: string;
  /** transmission distance in mm, as HueForge lists it: the higher, the more shows through */
  td: number;
  /** false leaves the spool out without deleting it */
  on: boolean }

/** Saved per browser, not per project: a shared design adapts to whoever opens it. */
export interface FilamentPrefs { on: boolean; shades: boolean; layer: number; spools: Spool[] }
/** What the model builder needs. Names stay out, so renaming a spool never rebuilds the model. */
export interface Paint { shades: boolean; layer: number; spools: { id: string; hex: string; td: number }[] }

/** How one colour of the design gets printed. */
export interface Recipe {
  want: string;
  /** the colour it will look like */ look: string;
  /** spool ids: what you see, and what shines through from below */ top: string; under: string | null;
  /** thickness of the top filament over the other one */ t: number; layers: number;
  /** how far the result is from the wanted colour (0 = the same, over 0.1 is easy to see) */ off: number;
  parts: string[];
}

export const LAYERS = [0.08, 0.12, 0.16, 0.2];
/** Bambu Studio and OrcaSlicer print the first layer at 0.2 mm in all their 0.4 mm nozzle profiles. */
export const FIRST_LAYER = 0.2;
export const DEFAULT_PREFS: FilamentPrefs = { on: false, shades: true, layer: 0.12, spools: [] };

/** Common colours to start from. The TDs follow Prusa's measured table for Prusament
 * (help.prusa3d.com, "HueForge filament transparency values"); in-between colours are estimates. */
export const COMMON: { name: string; hex: string; td: number }[] = [
  { name: "White", hex: "#ffffff", td: 5.1 },
  { name: "Black", hex: "#161616", td: 0.3 },
  { name: "Grey", hex: "#8e9089", td: 0.7 },
  { name: "Red", hex: "#d03036", td: 3.3 },
  { name: "Orange", hex: "#fe6e31", td: 6.6 },
  { name: "Yellow", hex: "#f7d32e", td: 7.6 },
  { name: "Green", hex: "#4fa845", td: 3 },
  { name: "Light blue", hex: "#3aa3dc", td: 6 },
  { name: "Blue", hex: "#1f4fbf", td: 3 },
  { name: "Purple", hex: "#6b3fa8", td: 4.5 },
  { name: "Pink", hex: "#f08bb4", td: 4.1 },
  { name: "Brown", hex: "#6b4229", td: 1.8 },
  { name: "Beige", hex: "#e7ceb4", td: 7 },
];

/* ---------------- colour ---------------- */

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
type Lab = [number, number, number];
/** OKLab: equal distances look about equally different. */
export function oklab(hex: string): Lab {
  const [r, g, b] = rgb(hex).map((v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
const far = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const colourGap = (a: string, b: string) => far(oklab(a), oklab(b));

export function guessTd(hex: string) {
  const c = oklab(hex);
  return COMMON.reduce((a, b) => (far(oklab(b.hex), c) < far(oklab(a.hex), c) ? b : a)).td;
}

/**
 * How much of what lies underneath a filament hides (0..1). It hides everything at a tenth of its TD
 * and thins out with the square root below that: the curve AutoForge fitted to real prints.
 */
export const coverage = (t: number, td: number) => Math.min(1, Math.sqrt(Math.max(0, t) / Math.max(1e-6, td * 0.1)));

export function layOver(top: string, below: string, cover: number) {
  const a = rgb(top), b = rgb(below);
  return "#" + a.map((v, i) => Math.round(v * cover + b[i] * (1 - cover)).toString(16).padStart(2, "0")).join("");
}

/* ---------------- the slicer's layers ---------------- */

const tidyZ = (v: number) => Math.round(v * 1e4) / 1e4;
/** The heights at which layers meet. A shade is only right when its filament change falls on one of them. */
export class LayerGrid {
  /** origin: the model height resting on the bed. dir: 1 printed as it stands, -1 printed upside down */
  constructor(readonly layer: number, readonly origin: number, readonly dir: 1 | -1) {}
  private snapped(u: number, round = Math.round) {
    if (u < FIRST_LAYER / 2) return 0;
    return FIRST_LAYER + Math.max(0, round((u - FIRST_LAYER) / this.layer - (round === Math.ceil ? 1e-6 : 0))) * this.layer;
  }
  /** nearest layer line to a model height */
  snap(z: number) { return tidyZ(this.origin + this.dir * this.snapped(this.dir * (z - this.origin))); }
  /** a height off the bed, rounded up to whole layers */
  whole(h: number) { return h <= 0 ? 0 : tidyZ(this.snapped(Math.max(h, FIRST_LAYER), Math.ceil)); }
  /** thicknesses of 1, 2, 3… layers going down into the part from a layer line at z */
  depths(z: number, max: number) {
    const u = this.dir * (z - this.origin), out: number[] = [];
    for (let k = 1; k < 200; k++) {
      let next: number;
      if (this.dir > 0) { next = u - k * this.layer; if (next < FIRST_LAYER - 1e-6) break; }
      else next = u < 1e-6 ? FIRST_LAYER + (k - 1) * this.layer : u + k * this.layer;
      const t = tidyZ(Math.abs(next - u));
      if (t > max + 1e-6) break;
      out.push(t);
    }
    return out;
  }
}

/* ---------------- matching ---------------- */

export interface Option { look: string; top: string; topHex: string; under: string | null; underHex: string; t: number; layers: number;
  /** thickness of the under filament */ u: number }

export const plainOptions = (p: Paint): Option[] =>
  p.spools.map((s) => ({ look: s.hex.toLowerCase(), top: s.id, topHex: s.hex.toLowerCase(), under: null, underHex: "", t: 0, layers: 0, u: 0 }));

/**
 * Everything a flat, raised shape can look like: any filament, on its own or thinly over any other.
 * `below` is what the shape stands on, which still shows when the whole stack is thin.
 */
export function stackOptions(p: Paint, height: number, below: string, depths: number[]): Option[] {
  const out = plainOptions(p).map((o, i) => ({ ...o, look: layOver(o.look, below, coverage(height, p.spools[i].td)) }));
  for (const b of p.spools) for (const [i, t] of depths.entries()) {
    const u = tidyZ(height - t);
    if (u < p.layer - 1e-6) break;
    const base = layOver(b.hex, below, coverage(u, b.td));
    for (const a of p.spools) {
      if (a === b || coverage(t, a.td) >= 1) continue; // it already hides the other one
      out.push({ look: layOver(a.hex, base, coverage(t, a.td)), top: a.id, topHex: a.hex.toLowerCase(), under: b.id, underHex: b.hex.toLowerCase(), t, layers: i + 1, u });
    }
  }
  return out;
}

/** The button top keeps one filament on the outside, with a slab of another buried under its face. */
export function slabOptions(p: Paint, room: number, depths: number[]): Option[] {
  const out = plainOptions(p);
  for (const b of p.spools) for (const [i, t] of depths.entries()) {
    const deeper = depths.filter((x) => x > t && x <= room + 1e-6);
    if (!deeper.length) break;
    // thick enough to hide the top's own filament behind it, when there is room for that
    const end = deeper.find((x) => coverage(x - t, b.td) >= 1) ?? deeper[deeper.length - 1];
    const u = tidyZ(end - t);
    for (const a of p.spools) {
      if (a === b || coverage(t, a.td) >= 1) continue;
      out.push({ look: layOver(a.hex, layOver(b.hex, a.hex, coverage(u, b.td)), coverage(t, a.td)), top: a.id, topHex: a.hex.toLowerCase(), under: b.id, underHex: b.hex.toLowerCase(), t, layers: i + 1, u });
    }
  }
  return out;
}

/** Colours that differ in the design should not end up the same, or a face vanishes into its head. */
const APART = 0.12, KEEP_APART = 0.8;
/** A plain filament wins over a mix that is only invisibly closer. */
const MIX_COST = 0.012;

/**
 * Pick one option per wanted colour: the closest one, unless that would hide it against another colour.
 * `beside` are colours already decided that the picks should stay apart from.
 */
export function match(items: { want: string; options: Option[] }[], beside: { want: string; look: string }[] = []): Option[] {
  const fixed = beside.map((b) => ({ want: oklab(b.want), look: oklab(b.look) }));
  const all = items.map(({ want, options }) => {
    const lab = oklab(want);
    const ranked = options.map((o) => { const l = oklab(o.look); return { o, lab: l, cost: far(l, lab) + (o.under ? MIX_COST : 0) }; })
      .sort((a, b) => a.cost - b.cost);
    return { want: lab, ranked: ranked.slice(0, 80), pick: ranked[0] };
  });
  const clash = (want: Lab, look: Lab, o: { want: Lab; look: Lab }) => Math.max(0, Math.min(APART, far(want, o.want)) - far(look, o.look));
  // the worst matches give way first, so a filament that fits perfectly keeps its colour
  const order = [...all].sort((a, b) => b.pick.cost - a.pick.cost);
  for (let sweep = 0, moved = true; moved && sweep < 6; sweep++) {
    moved = false;
    for (const it of order) {
      const others = [...fixed, ...all.filter((x) => x !== it).map((x) => ({ want: x.want, look: x.pick.lab }))];
      const score = (c: typeof it.pick) => c.cost + KEEP_APART * others.reduce((m, o) => Math.max(m, clash(it.want, c.lab, o)), 0);
      let best = it.pick, low = score(best) - 1e-6;
      for (const c of it.ranked) { if (c.cost >= low) break; const s = score(c); if (s < low) { low = s; best = c; } }
      if (best !== it.pick) { it.pick = best; moved = true; }
    }
  }
  return all.map((x) => x.pick.o);
}

export const recipe = (want: string, o: Option, part: string): Recipe =>
  ({ want: want.toLowerCase(), look: o.look, top: o.top, under: o.under, t: o.t, layers: o.layers, off: colourGap(want, o.look), parts: [part] });

/** One line per colour: parts that print the same way share it. */
export function mergeRecipes(list: Recipe[]) {
  const by = new Map<string, Recipe>();
  for (const r of list) {
    const key = [r.want, r.look, r.top, r.under, r.t].join("|"), old = by.get(key);
    if (!old) by.set(key, { ...r, parts: [...r.parts] });
    else for (const p of r.parts) if (!old.parts.includes(p)) old.parts.push(p);
  }
  return [...by.values()];
}

/** The mixes worth offering in a colour picker: every pair, without ones that look alike. */
export function shadeCard(p: Paint, limit = 42): string[] {
  const depths = Array.from({ length: 6 }, (_, i) => tidyZ((i + 1) * p.layer));
  const kept = p.spools.map((s) => oklab(s.hex)), out: string[] = [];
  // over an endless block of the other filament, so this is the shade at full strength
  const found = stackOptions(p, 100, "#808080", depths).filter((o) => o.under);
  for (const o of found) {
    const l = oklab(o.look);
    if (kept.some((k) => far(k, l) < 0.045)) continue;
    kept.push(l); out.push(o.look);
  }
  const hue = (h: string) => { const [L, a, b] = oklab(h); return Math.hypot(a, b) < 0.03 ? -10 + L : Math.round(Math.atan2(b, a) * 3) + (1 - L) / 2; };
  const step = Math.max(1, out.length / limit);
  return Array.from({ length: Math.min(limit, out.length) }, (_, i) => out[Math.floor(i * step)]).sort((a, b) => hue(a) - hue(b));
}

/* ---------------- saving ---------------- */

const KEY = "clicker-labs.filaments";
const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
export const clampTd = (v: number) => Math.max(0.1, Math.min(100, Number.isFinite(v) ? v : 4));

export function parsePrefs(text: string | null): FilamentPrefs {
  try {
    const j = JSON.parse(text ?? "") as Partial<FilamentPrefs> | null;
    if (!j || typeof j !== "object") return DEFAULT_PREFS;
    const seen = new Set<string>();
    const spools = (Array.isArray(j.spools) ? j.spools : []).filter((s) => s && isHex(s.hex) && typeof s.id === "string" && !seen.has(s.id) && seen.add(s.id))
      .map((s): Spool => ({ id: s.id, name: typeof s.name === "string" ? s.name.slice(0, 40) : "", hex: s.hex.toLowerCase(), td: clampTd(Number(s.td)), on: s.on !== false }));
    return { on: j.on === true, shades: j.shades !== false, layer: LAYERS.includes(j.layer as number) ? j.layer! : DEFAULT_PREFS.layer, spools };
  } catch { return DEFAULT_PREFS; }
}
export function loadPrefs() { try { return parsePrefs(localStorage.getItem(KEY)); } catch { return DEFAULT_PREFS; } }
export function savePrefs(p: FilamentPrefs) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage blocked: keep them for this session */ } }

/** null while the feature is off or there is nothing to print with. */
export function toPaint(p: FilamentPrefs): Paint | null {
  const spools = p.spools.filter((s) => s.on).map(({ id, hex, td }) => ({ id, hex, td }));
  return p.on && spools.length ? { shades: p.shades, layer: p.layer, spools } : null;
}
