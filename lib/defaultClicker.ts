import saved from "./defaultClicker.json";
import { proUses } from "./pro";
import { readKitItem, type Project } from "./starterKits";

/**
 * The clicker the studio opens with: Love from the starter kit, copied here
 * because kit files can be renamed or deleted from the gallery. To change it,
 * replace defaultClicker.json with any Save download.
 */
const item = readKitItem(saved, "my-clicker");
if (!item || !("design" in item)) throw new Error("defaultClicker.json isn't a complete clicker");
export const DEFAULT_CLICKER: Project = { v: 1, name: "my-clicker", design: item.design, art: item.art, locked: item.locked,
  // It opens by itself, so nothing it uses may ask for Pro.
  included: proUses(item.design) };
