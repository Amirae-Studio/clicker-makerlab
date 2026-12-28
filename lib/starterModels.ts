/**
 * The choices that change the model of a 3D clicker. The sidebar shows each one
 * as a picture of that model, and applies exactly what the picture shows.
 * tools/option-pictures/render.mjs draws the pictures (public/options/) from this
 * list, so run it after adding a choice or changing how one looks.
 *
 * Choices that only change a colour are swatches in components/StarterControls.tsx.
 */
import {
  PUFF_BITS, PUFF_CHARMS, PUFF_EDGES, PUFF_FACES, PUFF_LOOKS, PUFF_SHAPES, PUFF_SIDES, PUFF_TOPS, bakePuff, type Puff,
  CAKE_CANDY, CAKE_EXTRAS, CAKE_TOPPERS, CUPCAKES, FROSTINGS, ICING, WRAPPERS, bakeCupcake,
  ACCESSORIES, BILLS, BREEDS, BUNS, BURGER_MENU, CACTUS_FLOWERS, CACTUS_POTS, CACTUS_SOIL, CAPS, CHEESES, CONES, CONE_COLORS, CREAMS, DRIZZLES,
  EXPRESSIONS, FLOWER_POTS, FRUITS, GARNISHES, GILLS, HATS, ICE_EXPRESSIONS, ICE_FLAVOURS, MACARONS, MACARON_SHAPES, PATTIES, POTS, RECIPES, SAUCES,
  SAUCE_COLORS, SCOOPS, SLICES, STEMS, TOPPERS, TOPPER_COLORS, TOPPINGS, bakeMacaron, type SculptOptions, type Starter,
} from "./starters";
import { CUPS, MUG_PATTERNS, HANDLES, LATTE_ART, GARNISHES as COCOA_TOPPERS, CLASSIC_COFFEE, CLASSIC_COCOA, COFFEE_MENU, COCOA_MENU, pourDrink } from "./drinks";
import type { Design } from "./types";

/** What a choice sets. Everything else stays as it is. */
export type ModelChange = { sculpt?: Partial<SculptOptions>; colors?: Partial<Design["colors"]>; loop?: boolean };
/** How to picture a set of choices. All of a set share one frame, so sizes can be compared. */
export type Shot = {
  /** only the button or only the shell */
  stage?: "lid" | "shell";
  /** move in on these parts */
  focus?: string[];
  /** Y-up camera direction, where the starter's own angle hides the difference */
  dir?: [number, number, number];
  /** settings that keep other details out of the picture */
  pose?: Partial<SculptOptions>;
  /** each choice fills its own picture, for complete looks */
  alone?: boolean;
};
export type ModelSet = { items: Record<string, ModelChange>; shot: Shot };

const each = <T extends string>(items: readonly T[], change: (v: T) => ModelChange) => Object.fromEntries(items.map((v) => [v, change(v)]));
const names = <T extends object>(o: T) => Object.keys(o) as (keyof T & string)[];

const face = (items: readonly SculptOptions["face"][], pose?: Partial<SculptOptions>, dir?: Shot["dir"]): ModelSet => ({
  items: each(items, (v) => ({ sculpt: { face: v } })), shot: { focus: ["face", "mouth", "nose", "glints", "blush"], pose, dir },
});
const pot = (items: readonly SculptOptions["pot"][]): ModelSet => ({ items: each(items, (v) => ({ sculpt: { pot: v } })), shot: { stage: "shell", dir: [.2, .35, 1] } });
const looks = (items: Record<string, ModelChange>): ModelSet => ({ items, shot: { alone: true } });

/** Eyes and mouth are light on a charcoal bun. */
export const bunColors = (v: keyof typeof BUNS) => ({ lid: BUNS[v], shell: BUNS[v], charm: BUNS[v], detail: v === "Charcoal" ? "#fff0cb" : "#302132" });

const topView: [number, number, number] = [.22, 1.1, 1];

const cupShot: Shot = { stage: "shell", dir: [.1, .38, 1], pose: { saucer: false, mugPattern: "Plain" } };
const crockery: Record<string, ModelSet> = {
  cup: { items: each(CUPS, cup => ({ sculpt: { cup } })), shot: cupShot },
  handle: { items: each(HANDLES, handle => ({ sculpt: { handle } })),
    shot: { ...cupShot, pose: { ...cupShot.pose, cup: "Classic", rim: false }, dir: [.18, .19, 1], focus: ["handle"] } },
  pattern: { items: each(MUG_PATTERNS, mugPattern => ({ sculpt: { mugPattern } })),
    shot: { stage: "shell", dir: [0, .24, 1], pose: { saucer: false, rim: false } } },
};

/** The star and the heart share their options. */
const puff = (id: Puff): Record<string, ModelSet> => {
  const plain = { puffEdge: "None", puffCharm: "None", puffBits: "None", puffSide: "None", rim: false } as const;
  const over: [number, number, number] = [.1, 1.5, 1];
  return {
    look: looks(each(names(PUFF_LOOKS[id]), v => bakePuff(PUFF_LOOKS[id][v]))),
    shape: { items: each(PUFF_SHAPES, puffShape => ({ sculpt: { puffShape } })), shot: { pose: plain } },
    top: { items: each(PUFF_TOPS, puffTop => ({ sculpt: { puffTop } })), shot: { stage: "lid", dir: over, pose: { ...plain, face: "None" } } },
    edge: { items: each(PUFF_EDGES, puffEdge => ({ sculpt: { puffEdge } })), shot: { stage: "lid", dir: over, pose: { ...plain, face: "None" } } },
    charm: { items: each(PUFF_CHARMS, puffCharm => ({ sculpt: { puffCharm } })), shot: { stage: "lid", dir: over, pose: plain } },
    bits: { items: each(PUFF_BITS, puffBits => ({ sculpt: { puffBits } })), shot: { stage: "lid", dir: over, pose: plain } },
    side: { items: each(PUFF_SIDES, puffSide => ({ sculpt: { puffSide } })), shot: { pose: plain, dir: over } },
    face: face(PUFF_FACES, plain, [.05, 1.9, 1]),
  };
};

export const STARTER_MODELS: Partial<Record<Starter, Record<string, ModelSet>>> = {
  star: puff("star"),
  heart: puff("heart"),
  latte: {
    ...crockery,
    classics: looks(each(names(CLASSIC_COFFEE), v => pourDrink(CLASSIC_COFFEE[v]))),
    menu: looks(each(names(COFFEE_MENU), v => pourDrink(COFFEE_MENU[v]))),
    art: { items: each(LATTE_ART, latteArt => ({ sculpt: { latteArt } })), shot: { stage: "lid", dir: [.1, 1.85, 1], pose: { crema: false } } },
  },
  cocoa: {
    ...crockery,
    classics: looks(each(names(CLASSIC_COCOA), v => pourDrink(CLASSIC_COCOA[v]))),
    menu: looks(each(names(COCOA_MENU), v => pourDrink(COCOA_MENU[v]))),
    topper: { items: each(COCOA_TOPPERS, cocoaTopper => ({ sculpt: { cocoaTopper } })),
      shot: { stage: "lid", dir: [.1, .78, 1], pose: { whip: false, mallows: 3 } } },
  },
  icecream: {
    recipe: looks(each(names(RECIPES), (v) => {
      const { cone, scoop, first, second, ...rest } = RECIPES[v];
      return {
        sculpt: { twoTone: false, sauce: "None", topping: "None", jimmies: 0, dippedRim: false, face: "None", ...rest, cone, scoop },
        colors: { shell: CONE_COLORS[cone], charm: CONE_COLORS[cone], lid: ICE_FLAVOURS[first],
          extra: ICE_FLAVOURS[second ?? "Vanilla"], cream: "#fffaf0", trim: SAUCE_COLORS.Chocolate, accent: "#e3263f" },
      };
    })),
    scoop: { items: each(SCOOPS, (scoop) => ({ sculpt: { scoop } })), shot: { pose: { jimmies: 0 } } },
    cone: { items: each(CONES, (cone) => ({ sculpt: { cone }, colors: { shell: CONE_COLORS[cone], charm: CONE_COLORS[cone] } })), shot: { stage: "shell", dir: [.17, .4, 1] } },
    sauce: { items: each(SAUCES, (sauce) => ({ sculpt: { sauce } })), shot: { stage: "lid", pose: { jimmies: 0 } } },
    topping: { items: each(TOPPINGS, (topping) => ({ sculpt: { topping } })), shot: { stage: "lid", focus: ["cherry", "stalk", "whip", "berry", "wafer", "flake", "cookie"], pose: { jimmies: 0, scoop: "Scoop" } } },
    face: face(ICE_EXPRESSIONS, { jimmies: 0, scoop: "Scoop" }),
  },
  melted: {
    cone: { items: each(CONES, (cone) => ({ sculpt: { cone }, colors: { lid: CONE_COLORS[cone] } })), shot: {} },
    face: face(ICE_EXPRESSIONS),
  },
  burger: {
    menu: looks(each(names(BURGER_MENU), (v) => {
      const o = BURGER_MENU[v];
      return {
        sculpt: { patty: o.patty, slices: o.slices, cheese: !!o.cheese, lettuce: o.lettuce, seeds: o.seeds, face: o.face },
        colors: { ...bunColors(o.bun), trim: PATTIES[o.patty], wafer: SLICES[o.slices], extra: CHEESES[o.cheese ?? "Cheddar"] },
      };
    })),
    patty: { items: each(names(PATTIES), (patty) => ({ sculpt: { patty }, colors: { trim: PATTIES[patty] } })), shot: { pose: { cheese: false, face: "None" }, dir: [.2, .1, 1] } },
    slices: { items: each(names(SLICES), (slices) => ({ sculpt: { slices }, colors: { wafer: SLICES[slices] } })), shot: { pose: { cheese: false, pickles: false, face: "None" }, dir: [.2, .1, 1] } },
    face: face(ICE_EXPRESSIONS),
  },
  capybara: {
    topper: { items: each(TOPPERS, (topper) => ({ sculpt: { topper }, colors: { lid: TOPPER_COLORS[topper][0], extra: TOPPER_COLORS[topper][1] } })), shot: { stage: "lid" } },
    face: face(EXPRESSIONS),
  },
  turtle: {
    fruit: { items: each(names(FRUITS), (fruit) => {
      const [lid, trim, extra] = FRUITS[fruit];
      return { sculpt: { fruit }, colors: { lid, trim, extra } };
    }), shot: { stage: "lid" } },
    face: face(EXPRESSIONS),
  },
  frog: { face: face(EXPRESSIONS) },
  duck: {
    hat: { items: each(["None", "Bucket", "Sailor"] as const, (hat) => ({ sculpt: { hat } })), shot: { stage: "lid" } },
    bill: { items: each(BILLS, (bill) => ({ sculpt: { bill } })), shot: { focus: ["beak", "face", "blush"] } },
  },
  axolotl: {
    gills: { items: each(GILLS, (gills) => ({ sculpt: { gills } })), shot: {} },
    face: face(EXPRESSIONS),
  },
  ghost: {
    hat: { items: each(HATS, (hat) => ({ sculpt: { hat } })), shot: { stage: "lid", pose: { pumpkin: false } } },
    face: face(EXPRESSIONS, { pumpkin: false }),
  },
  paw: {
    animal: { items: each(["Cat", "Dog", "Bear"] as const, (animal) => ({ sculpt: { animal } })), shot: {} },
    pad: { items: each(["Bean", "Round", "Heart"] as const, (pad) => ({ sculpt: { pad } })), shot: {} },
  },
  cupcake: {
    flavour: looks(each(names(CUPCAKES), v => bakeCupcake(CUPCAKES[v]))),
    wrapper: { items: each(WRAPPERS, wrapper => ({ sculpt: { wrapper } })), shot: { stage: "shell", dir: [.18, .38, 1] } },
    frosting: { items: each(FROSTINGS, frosting => ({ sculpt: { frosting } })),
      shot: { stage: "lid", pose: { cakeTopper: "None", cakeExtra: "None" } } },
    topper: { items: each(CAKE_TOPPERS, cakeTopper => ({ sculpt: { cakeTopper },
      colors: cakeTopper === "None" || cakeTopper === "Cookie" ? undefined : {
        accent: cakeTopper === "Blueberries" ? CAKE_CANDY.Indigo : ICING.Raspberry,
        ...(["Strawberry", "Raspberry", "Blueberries"].includes(cakeTopper) && { leaf: "#65bd78" }),
        ...(cakeTopper === "Candy cane" && { sprinkle: ICING.Vanilla }),
      } })),
      shot: { stage: "lid", focus: ["fruit", "leaves", "stalk", "cookie", "heart", "cane"], pose: { cakeExtra: "None", twoTone: false } } },
    extras: { items: each(CAKE_EXTRAS, cakeExtra => ({ sculpt: { cakeExtra } })),
      shot: { stage: "lid", dir: [.18, .94, 1], pose: { cakeTopper: "None", twoTone: false } } },
  },
  macaron: {
    flavour: looks(each(names(MACARONS), (v) => { const [sculpt, colors] = bakeMacaron(MACARONS[v]); return { sculpt, colors }; })),
    biscuit: { items: each(MACARON_SHAPES, (biscuit) => ({ sculpt: { biscuit } })), shot: { dir: topView, pose: { garnish: "None" } } },
    cream: { items: each(CREAMS, (cream) => ({ sculpt: { cream } })), shot: { pose: { garnish: "None" }, dir: [.22, .2, 1] } },
    garnish: { items: each(names(GARNISHES), (garnish) => ({ sculpt: { garnish }, ...(GARNISHES[garnish] && { colors: { wafer: GARNISHES[garnish] } }) })), shot: { stage: "lid", dir: [.22, .8, 1] } },
    drizzle: { items: each(DRIZZLES, (drizzle) => ({ sculpt: { drizzle } })), shot: { stage: "lid", dir: [.22, .8, 1], pose: { garnish: "None" } } },
    face: face(ICE_EXPRESSIONS, { garnish: "None" }, [.15, 1.8, 1]),
  },
  egg: {
    white: { items: each(["Wavy", "Flower", "Round"] as const, (white) => ({ sculpt: { white } })), shot: {} },
    face: face(EXPRESSIONS),
  },
  panic: { housing: { items: each(["Square", "Round", "Hex"] as const, (housing) => ({ sculpt: { housing } })), shot: {} } },
  cat: {
    breed: looks(each(names(BREEDS), (v) => { const [lid, trim, fur, ears] = BREEDS[v]; return { sculpt: { fur, ears }, colors: { lid, trim } }; })),
    fur: { items: each(["Solid", "Tabby", "Bicolour", "Patches"] as const, (fur) => ({ sculpt: { fur } })), shot: { stage: "lid" } },
    ears: { items: each(["Pointy", "Round", "Folded"] as const, (ears) => ({ sculpt: { ears } })), shot: { stage: "lid" } },
    face: face(EXPRESSIONS),
  },
  mushroom: {
    cap: { items: each(CAPS, (cap) => ({ sculpt: { cap } })), shot: { stage: "lid" } },
    stem: { items: each(STEMS, (stem) => ({ sculpt: { stem } })), shot: { stage: "shell" } },
    face: face(EXPRESSIONS),
    accessory: { items: each(ACCESSORIES, (accessory) => ({ sculpt: { accessory } })), shot: { stage: "lid" } },
    use: { items: { "Desk toy": { loop: false, sculpt: { magnet: false } }, Keychain: { loop: true, sculpt: { magnet: false } }, Magnet: { loop: false, sculpt: { magnet: true } } }, shot: { stage: "shell", dir: [1, .45, -.45] } },
  },
  tulip: { pot: pot(FLOWER_POTS) },
  rose: { pot: pot(FLOWER_POTS) },
  bamboo: { pot: pot(POTS) },
  pricklypear: { pot: pot(POTS) },
  echeveria: {
    leaf: { items: { Rounded: { sculpt: { pointed: false } }, Pointed: { sculpt: { pointed: true } } }, shot: { stage: "lid" } },
    pot: pot(POTS),
  },
  cactus: {
    spines: { items: { Bare: { sculpt: { dots: false, tufts: false } }, Pearls: { sculpt: { dots: true, tufts: false } }, Tufts: { sculpt: { dots: true, tufts: true } } },
      shot: { focus: ["crown"], pose: { flowering: false } } },
    flower: { items: { None: { sculpt: { flowering: false } }, ...each(CACTUS_FLOWERS, (cactusFlower) => ({ sculpt: { flowering: true, cactusFlower } })) }, shot: { stage: "lid" } },
    place: { items: { Top: { sculpt: { sideFlower: false } }, Side: { sculpt: { sideFlower: true } } }, shot: { stage: "lid" } },
    pot: pot(CACTUS_POTS),
    soil: { items: { Pebbles: { sculpt: { pebbles: true }, colors: { lid: CACTUS_SOIL.Pebbles } }, Sand: { sculpt: { pebbles: false }, colors: { lid: CACTUS_SOIL.Sand } } }, shot: { focus: ["pebbles", "soil"], dir: [.2, .9, 1] } },
  },
};

/** Whether the design has everything this choice sets. Colours count only for complete looks, since any part can be recoloured. */
export function isChosen(d: Design, { items, shot }: ModelSet, item: string) {
  const { sculpt, colors, loop } = items[item];
  const same = <T extends object>(now: T, want: Partial<T> = {}) => (Object.keys(want) as (keyof T)[]).every((k) => now[k] === want[k]);
  return same(d.sculpt, sculpt) && (!shot.alone || same(d.colors, colors)) && (loop === undefined || d.charm.on === loop);
}

export function applyChoice(d: Design, { sculpt, colors, loop }: ModelChange): Design {
  return { ...d, sculpt: { ...d.sculpt, ...sculpt }, colors: { ...d.colors, ...colors }, charm: loop === undefined ? d.charm : { ...d.charm, on: loop } };
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
/** Under public/options/, without the extension. */
export const pictureName = (starter: Starter, set: string, item: string) => `${starter}/${set}-${slug(item)}`;
