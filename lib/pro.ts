import { isBurger, isCollectible, isIceCream, STARTERS, type Starter } from "./starters";
import { TEXTURES, type Texture } from "./shell";
import type { Design } from "./types";
import type { Project } from "./starterKits";

/** Everything not listed here is Pro, so a new pattern starts out as Pro. */
const FREE_TEXTURES: Texture[] = ["smooth", "fluted", "scallop", "rings"];

export const isProTexture = (id: Texture) => !FREE_TEXTURES.includes(id);
export const isProStarter = (id: Starter) => isCollectible(id) || isIceCream(id) || isBurger(id);

/** One Pro thing in a design. "clicker" is a Pro clicker from the starter kit. */
export type ProUse = "clicker" | "message" | `starter:${Starter}` | `texture:${Texture}`;

/** The Pro features a design uses, whoever made it. */
export function proUses(d: Design): ProUse[] {
  const uses: ProUse[] = [];
  if (d.starter && isProStarter(d.starter)) uses.push(`starter:${d.starter}`);
  if (isProTexture(d.shell.texture)) uses.push(`texture:${d.shell.texture}`);
  // Lettering can also be engraved below, which is the same feature by another route.
  if (d.under.text.trim() || d.texts.some(t => t.surface === "underside")) uses.push("message");
  return uses;
}

/** What still needs Pro. A free kit clicker brings its own pattern or message along for free. */
export function proNeeds({ design, pro, included = [] }: Pick<Project, "design" | "pro" | "included">): ProUse[] {
  return [...(pro ? ["clicker" as const] : []), ...proUses(design).filter(use => !included.includes(use))];
}

export function describeUse(use: ProUse) {
  if (use === "clicker") return "This ready-made clicker is part of Pro.";
  if (use === "message") return "Engraving the bottom of your clicker is part of Pro.";
  const [kind, id] = use.split(":");
  if (kind === "starter") return `${STARTERS[id as Starter].name} is part of Pro.`;
  if (id === "custom") return "Making your own wall pattern is part of Pro.";
  return `The ${TEXTURES.find(t => t.id === id)?.label ?? id} wall pattern is part of Pro.`;
}
