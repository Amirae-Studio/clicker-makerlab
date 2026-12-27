import type { Paths } from "./geom";
import { migrateDesign, TRACE_PRESETS, type Artwork, type Design } from "./types";

/** Starter kit groups, in the order the gallery shows them. */
export const KIT_CATEGORIES = [
  "Animals", "Sea creatures", "Birds", "Fruits and vegetables", "Flowers", "Letters", "Foods", "Emojis",
  "Vehicles & Machines", "Gaming & tech", "Sports", "Musical instruments", "Others",
] as const;
export type KitCategory = typeof KIT_CATEGORIES[number];

export type Project = {
  v: 1; name: string; design: Design; art: Artwork | null; locked?: Paths;
  /** A Pro clicker from the starter kit, or a design made from one. */
  pro?: true;
  /** Pro features that came with a free kit clicker, so they stay free in designs made from it (lib/pro.ts). */
  included?: string[];
};
export type KitProject = Project & { preview?: string; category?: KitCategory };
export type KitItem = KitProject & { id: string };

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isArtwork(a: unknown): a is Artwork {
  return record(a) && typeof a.src === "string" && a.src.startsWith("data:image/") &&
    typeof a.preset === "string" && Object.hasOwn(TRACE_PRESETS, a.preset) &&
    Array.isArray(a.layers) && Array.isArray(a.palette) && Array.isArray(a.mapping) &&
    record(a.recolor) && record(a.lift) && (a.pieces == null || Array.isArray(a.pieces));
}

// Accept ordinary Save downloads, including projects that predate newer design settings.
export function readKitItem(value: unknown, fallbackName: string): KitProject | null {
  if (!record(value)) return null;
  const name = typeof value.name === "string" && value.name.trim() || fallbackName;
  const d = value.design;
  if (!record(d) || !record(d.shape) || typeof d.shape.id !== "string" ||
      (d.texts !== undefined && !Array.isArray(d.texts))) return null;
  const design = migrateDesign(d);
  const art = design.starter ? null : value.art ?? null;
  if (art !== null && !isArtwork(art)) return null;
  const project: KitProject = { v: 1, name, design, art };
  if (typeof value.preview === "string" && /^data:image\/(png|webp);base64,[A-Za-z0-9+/]+=*$/.test(value.preview)) {
    project.preview = value.preview;
  }
  // Plain Save downloads have no category. The gallery lists those, and unknown ones, under Others.
  const category = KIT_CATEGORIES.find(c => c === value.category);
  if (category) project.category = category;
  if (value.pro === true) project.pro = true;
  if (Array.isArray(value.included) && value.included.length && value.included.every(use => typeof use === "string")) {
    project.included = value.included;
  }
  if (design.shape.lock && Array.isArray(value.locked) && value.locked.every(path =>
    Array.isArray(path) && path.every(p => record(p) && Number.isFinite(p.X) && Number.isFinite(p.Y))
  )) project.locked = value.locked;
  return project;
}
