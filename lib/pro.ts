import config from "./pro.json";
import { STARTERS, type Starter } from "./starters";
import { TEXTURES, type Texture } from "./shell";
import type { Design } from "./types";
import type { Project } from "./starterKits";

/** What pro.json holds. It lists what is free, so anything new starts out as Pro. */
export type ProConfig = { free: { starters: string[]; textures: string[]; features: string[] } };
/** Change it at /pro while `next dev` runs, or by hand. */
export const PRO_CONFIG: ProConfig = config;

/** Features on the underside that can be Pro. */
export const PRO_FEATURES = {
  message: { label: "Text on the base", hint: "The secret message, its colours and highlights." },
  feet: { label: "Dimples for rubber feet", hint: "Four round pockets in the base." },
} as const;
export type ProFeature = keyof typeof PRO_FEATURES;

const { free } = PRO_CONFIG;
/** A plain wall is what every design starts from, so it is always free. */
export const isProTexture = (id: Texture) => id !== "smooth" && !free.textures.includes(id);
export const isProStarter = (id: Starter) => !free.starters.includes(id);
export const isProFeature = (id: ProFeature) => !free.features.includes(id);

/** One Pro thing in a design. "clicker" is a Pro clicker from the starter kit. */
export type ProUse = "clicker" | ProFeature | `starter:${Starter}` | `texture:${Texture}`;

/** The Pro features a design uses, whoever made it. */
export function proUses(d: Design): ProUse[] {
  const uses: ProUse[] = [];
  if (d.starter && isProStarter(d.starter)) uses.push(`starter:${d.starter}`);
  if (isProTexture(d.shell.texture)) uses.push(`texture:${d.shell.texture}`);
  // Lettering from the Text panel can also go below, which is the same feature by another route.
  if (isProFeature("message") && (d.under.text.trim() || d.texts.some(t => t.surface === "underside"))) uses.push("message");
  if (isProFeature("feet") && d.under.feet) uses.push("feet");
  return uses;
}

/** What still needs Pro. A free kit clicker brings its own pattern or message along for free. */
export function proNeeds({ design, pro, included = [] }: Pick<Project, "design" | "pro" | "included">): ProUse[] {
  return [...(pro ? ["clicker" as const] : []), ...proUses(design).filter(use => !included.includes(use))];
}

export function describeUse(use: ProUse) {
  if (use === "clicker") return "This ready-made clicker is part of Pro.";
  if (use === "message") return "Text on the bottom of your clicker is part of Pro.";
  if (use === "feet") return "Dimples for rubber feet are part of Pro.";
  const [kind, id] = use.split(":");
  if (kind === "starter") return `${STARTERS[id as Starter].name} is part of Pro.`;
  if (id === "custom") return "Making your own wall pattern is part of Pro.";
  return `The ${TEXTURES.find(t => t.id === id)?.label ?? id} wall pattern is part of Pro.`;
}
