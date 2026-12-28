import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { canEdit } from "../../../lib/localOnly";
import { PRO_FEATURES, type ProConfig } from "../../../lib/pro";
import { STARTER_IDS } from "../../../lib/starters";
import { TEXTURES } from "../../../lib/shell";

const path = join(process.cwd(), "lib/pro.json");
const known: Record<keyof ProConfig["free"], readonly string[]> = {
  starters: STARTER_IDS,
  // A plain wall is what every design starts from, so it can't be sold.
  textures: TEXTURES.map(t => t.id).filter(id => id !== "smooth"),
  features: Object.keys(PRO_FEATURES),
};

/** Move built-in clickers, wall patterns or underside features between Free and Pro. */
export async function PATCH(request: Request) {
  if (!canEdit(request)) return new Response(null, { status: 403 });
  const { kind, ids, pro } = await request.json().catch(() => null) ?? {};
  if (typeof kind !== "string" || !Object.hasOwn(known, kind) || typeof pro !== "boolean" || !Array.isArray(ids)) return new Response(null, { status: 400 });
  const all = known[kind as keyof typeof known];
  if (!ids.every(id => all.includes(id))) return new Response(null, { status: 400 });
  // Read and write in one go, so quick clicks can't overwrite each other.
  const config = JSON.parse(readFileSync(path, "utf8"));
  const free = new Set<string>(config.free[kind]);
  for (const id of ids) if (pro) free.delete(id); else free.add(id);
  config.free[kind] = all.filter(id => free.has(id));
  writeFileSync(path, JSON.stringify(config, null, 2) + "\n");
  return new Response(null, { status: 204 });
}
