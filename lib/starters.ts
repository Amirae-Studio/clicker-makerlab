import { DEFAULT_DRINK, type DrinkOptions } from "./drinks";

export const COLLECTIBLES = {
  capybara: { name: "Capybara Buddy", size: 38, shell: "#cd8854", lid: "#ff9826", background: "#ffebd4", trim: "#864934", accent: "#ff9591", cream: "#fff1ce", extra: "#72a846", elevation: 20 },
  turtle: { name: "Fruit Turtle", size: 44, shell: "#8cd5a0", lid: "#fb415d", background: "#d7f6ec", trim: "#42975e", accent: "#ff8199", cream: "#fff4c3", extra: "#ffdf70", elevation: 42 },
  frog: { name: "Froggy", size: 45, shell: "#389f7b", lid: "#a8e764", background: "#e4f6ce", trim: "#ffba29", accent: "#ff88a2", cream: "#fff8cf", extra: "#ee5369", elevation: 34 },
  duck: { name: "Duck in a Tub", size: 46, shell: "#9dc5ff", lid: "#ffda4c", background: "#dff4ff", trim: "#ff8825", accent: "#ff9894", cream: "#fffdf6", extra: "#55cce1", elevation: 26 },
  axolotl: { name: "Axolotl", size: 45, shell: "#ff9bbe", lid: "#ffd2de", background: "#ffe4ee", trim: "#ee5187", accent: "#ff8297", cream: "#fff8f1", extra: "#b365bc", elevation: 42 },
  ghost: { name: "Boo Ghost", size: 43, shell: "#b6a0e6", lid: "#fff9f5", background: "#e8e1fc", trim: "#6445a0", accent: "#ff9ab9", cream: "#ff9c27", extra: "#ffc651", elevation: 25 },
} as const;
export type Collectible = keyof typeof COLLECTIBLES;
export const isCollectible = (id: string | null | undefined): id is Collectible => !!id && Object.hasOwn(COLLECTIBLES, id);

export const ICE_CREAMS = {
  icecream: { name: "Ice Cream", size: 38, shell: "#e2ab62", lid: "#ff9db8", background: "#fff0dc", trim: "#5b2f1f", accent: "#e3263f", cream: "#fffaf0", extra: "#fff3dc", elevation: 15 },
  melted: { name: "Melted Cone", size: 44, shell: "#a9def0", lid: "#e2ab62", background: "#e3f5fb", trim: "#5b2f1f", accent: "#ff8e9c", cream: "#fffaf0", extra: "#fff3dc", elevation: 17 },
} as const;
export type IceCream = keyof typeof ICE_CREAMS;
export const isIceCream = (id: string | null | undefined): id is IceCream => !!id && Object.hasOwn(ICE_CREAMS, id);

export const BURGERS = {
  burger: { name: "Burger", size: 38, shell: "#dd9c58", lid: "#dd9c58", background: "#ffeccf", trim: "#6a3d28", accent: "#e23b2e", cream: "#fff0cb", extra: "#ffb81f", elevation: 17 },
} as const;
export type Burger = keyof typeof BURGERS;
export const isBurger = (id: string | null | undefined): id is Burger => !!id && Object.hasOwn(BURGERS, id);

export const BUNS = { Golden: "#dd9c58", Brioche: "#b9682f", Charcoal: "#3b3538", Strawberry: "#f5a3b7" } as const;
export const PATTIES = { Beef: "#6a3d28", Chicken: "#d98a35", Veggie: "#7a7f3c" } as const;
export const SLICES = { Tomato: "#e23b2e", Onion: "#e6cdea", Pickle: "#74982f" } as const;
export const CHEESES = { Cheddar: "#ffb81f", Swiss: "#ffe58a", "Red Leicester": "#f5762a" } as const;
type Order = {
  bun: keyof typeof BUNS; patty: keyof typeof PATTIES; slices: keyof typeof SLICES; cheese?: keyof typeof CHEESES;
  lettuce: boolean; seeds: number; face: typeof ICE_EXPRESSIONS[number];
};
export const BURGER_MENU: Record<string, Order> = {
  Classic: { bun: "Golden", patty: "Beef", slices: "Tomato", cheese: "Cheddar", lettuce: true, seeds: 28, face: "Happy" },
  "Crispy chicken": { bun: "Brioche", patty: "Chicken", slices: "Pickle", cheese: "Swiss", lettuce: true, seeds: 0, face: "Excited" },
  Veggie: { bun: "Golden", patty: "Veggie", slices: "Tomato", lettuce: true, seeds: 40, face: "Sleepy" },
  Midnight: { bun: "Charcoal", patty: "Beef", slices: "Onion", cheese: "Red Leicester", lettuce: true, seeds: 34, face: "Grumpy" },
  "Sweet berry": { bun: "Strawberry", patty: "Beef", slices: "Tomato", cheese: "Swiss", lettuce: true, seeds: 22, face: "Silly" },
};

export const CONES = ["Cake cone", "Waffle cone", "Sugar cone", "Waffle bowl", "Paper cup"] as const;
export const CONE_COLORS: Record<typeof CONES[number], string> = {
  "Cake cone": "#e2ab62", "Waffle cone": "#cf8b43", "Sugar cone": "#b9713a", "Waffle bowl": "#d99a50", "Paper cup": "#fff8f0",
};
export const SCOOPS = ["Soft serve", "Twist", "Scoop", "Double scoop"] as const;
export const SAUCES = ["None", "Dipped", "Drizzle"] as const;
export const TOPPINGS = ["None", "Cherry", "Whip and cherry", "Strawberry", "Wafer roll", "Chocolate flake", "Cookie"] as const;
export const ICE_FLAVOURS = {
  Vanilla: "#fff3dc", Strawberry: "#ff9db8", Chocolate: "#7a4630", Mint: "#a5e3c4",
  Blueberry: "#a9a0ec", Mango: "#ffc043", Bubblegum: "#a9def0", Matcha: "#a9c46c",
} as const;
export const SAUCE_COLORS = { Chocolate: "#5b2f1f", Caramel: "#c9782b", Berry: "#c22750", White: "#fffaf0" } as const;

type Recipe = {
  cone: typeof CONES[number]; scoop: typeof SCOOPS[number]; first: keyof typeof ICE_FLAVOURS; second?: keyof typeof ICE_FLAVOURS;
  twoTone?: boolean; sauce?: typeof SAUCES[number]; topping?: typeof TOPPINGS[number]; jimmies?: number; dippedRim?: boolean; face?: typeof ICE_EXPRESSIONS[number];
};
export const RECIPES: Record<string, Recipe> = {
  "Strawberry whip": { cone: "Cake cone", scoop: "Soft serve", first: "Strawberry", jimmies: 26 },
  "Choc-vanilla twist": { cone: "Waffle cone", scoop: "Twist", first: "Vanilla", second: "Chocolate", twoTone: true },
  "Classic vanilla": { cone: "Cake cone", scoop: "Soft serve", first: "Vanilla" },
  "Mint choc chip": { cone: "Waffle cone", scoop: "Scoop", first: "Mint", sauce: "Drizzle", topping: "Cookie", dippedRim: true },
  "Cherry double": { cone: "Sugar cone", scoop: "Double scoop", first: "Mint", second: "Strawberry", sauce: "Dipped", topping: "Cherry", jimmies: 20 },
  "Sundae bowl": { cone: "Waffle bowl", scoop: "Scoop", first: "Strawberry", sauce: "Drizzle", topping: "Whip and cherry", jimmies: 16 },
  "Blueberry buddy": { cone: "Paper cup", scoop: "Scoop", first: "Blueberry", topping: "Wafer roll", face: "Happy" },
  "Flake 99": { cone: "Cake cone", scoop: "Soft serve", first: "Vanilla", topping: "Chocolate flake" },
};

export const TOPPERS = ["Orange", "Duck", "Mushroom", "Frog", "Hat", "Mini capybara"] as const;
export const TOPPER_COLORS = {
  Orange: ["#ff9826","#72a846"], Duck: ["#ffd94c","#ff822b"], Mushroom: ["#ef4553","#864934"],
  Frog: ["#90cd52","#864934"], Hat: ["#f2c06b","#ed5264"], "Mini capybara": ["#d99e69","#854634"],
} as const;
export const FRUITS = {
  Strawberry: ["#fb415d", "#42975e", "#ffdf70"],
  Kiwi: ["#b9de55", "#719d44", "#fff5b6"],
  Watermelon: ["#ee4560", "#238257", "#bfe778"],
  Orange: ["#ffa323", "#64ad46", "#fff3bc"],
} as const;
export const HATS = ["None", "Bucket", "Sailor", "Witch", "Pumpkin"] as const;
export const GILLS = ["Feathery", "Petal", "Frilly"] as const;
export const BILLS = ["Smile", "Quack", "Pout"] as const;

export const POTS = ["Classic", "Fluted", "Bowl", "Faceted"] as const;
export const GLAZES = {
  Clay: "#d7784c", Ivory: "#fff1d9", Jade: "#6db9a6", Peach: "#ffb199", Sky: "#8cbfe7", Lilac: "#c1a7e8",
} as const;
export const BLOOMS = { Coral: "#ff6178", Cherry: "#e73256", Blush: "#ff99bd", Gold: "#ffb338", Lilac: "#b891ef", Ivory: GLAZES.Ivory } as const;
export const CACTUS_POTS = [...POTS, "Dimpled"] as const;
export const CACTUS_FLOWERS = ["Daisy", "Star", "Lotus"] as const;
export const CACTUS_GREENS = { Jade: "#328967", Sage: "#74ab8a", Pine: "#246957", Lime: "#a7cf53", Moss: "#709b40", Mint: "#58aa95" } as const;
export const CACTI = {
  barrel: { name: "Barrel", green: "Jade", ribs: 9, spines: "Pearls", flower: "Star", petals: "Cherry", pot: "Classic", glaze: "Clay" },
  torch: { name: "Torch", green: "Pine", ribs: 14, spines: "Pearls", flower: "None", petals: "Gold", pot: "Classic", glaze: "Clay" },
  trio: { name: "Trio", green: "Mint", ribs: 8, spines: "Bare", flower: "None", petals: "Ivory", pot: "Classic", glaze: "Clay" },
  saguaro: { name: "Saguaro", green: "Moss", ribs: 10, spines: "Bare", flower: "None", petals: "Coral", pot: "Dimpled", glaze: "Clay" },
  ears: { name: "Bunny ears", green: "Lime", ribs: 8, spines: "Pearls", flower: "Daisy", petals: "Blush", pot: "Bowl", glaze: "Ivory" },
  cushion: { name: "Pincushion", green: "Sage", ribs: 12, spines: "Bare", flower: "Lotus", petals: "Lilac", pot: "Dimpled", glaze: "Ivory" },
} as const;
export type Cactus = keyof typeof CACTI;
const playfulCacti = {
  barrel: { name: "Snowcap", pot: "Bowl", shell: "#ffcba8", leaf: "#62a44c", accent: BLOOMS.Cherry,
    settings: { plantHeight: 85, ribs: 7, tufts: true, flowering: false, ribTwist: 20 } },
  torch: { name: "Lemon Twist", pot: "Fluted", shell: GLAZES.Ivory, leaf: "#a5ce51", accent: BLOOMS.Ivory,
    settings: { plantHeight: 85, ribs: 7, flowering: true, dots: false, ribTwist: 45, flowerSize: 105 } },
  trio: { name: "Pink Dunes", pot: "Bowl", shell: "#f9be9d", leaf: "#66ab4a", accent: "#ff86af",
    settings: { ribs: 7, flowering: true, sideFlower: true, flowerSize: 105, ribTwist: 15 } },
  saguaro: { name: "Desert Sunset", pot: "Classic", shell: GLAZES.Ivory, leaf: "#56a374", accent: "#fa4946",
    settings: { ribs: 8, flowering: true, cactusFlower: "Star", dots: true, flowerSize: 90, plantHeight: 90 } },
  ears: { name: "Coral Kiss", pot: "Classic", shell: GLAZES.Clay, leaf: "#93c450", accent: "#f84251",
    settings: { dots: false, sideFlower: true, flowerSize: 115, plantHeight: 85 } },
  cushion: { name: "Apricot Swirl", pot: "Faceted", shell: "#ffd6b7", leaf: "#389377", accent: "#ff914c",
    settings: { plantHeight: 85, ribTwist: -45, ribs: 10, flowerSize: 110 } },
} as const;

export const CACTUS_SOIL = { Pebbles: "#573b30", Sand: "#e7b775" };
export function cactusPreset(cactus: Cactus, playful = false) {
  const { name, green, ribs, spines, flower, petals, pot, glaze } = CACTI[cactus];
  const alt = playful ? playfulCacti[cactus] : null;
  const shell = alt?.shell ?? GLAZES[glaze], pebbles = pot !== "Dimpled";
  const sculpt = {
    cactus, playful, pot: alt?.pot ?? pot, pebbles, ribs, plantHeight: 100, dots: spines !== "Bare", tufts: false, ribTwist: 0,
    flowering: flower !== "None", cactusFlower: flower === "None" ? "Daisy" as const : flower, flowerSize: 100, sideFlower: false,
    ...alt?.settings,
  };
  return {
    name: alt?.name ?? name, image: `/options/cacti/${playful ? "alt-" : ""}${cactus}.webp`, sculpt,
    colors: {
      shell, charm: shell, lid: pebbles ? CACTUS_SOIL.Pebbles : CACTUS_SOIL.Sand, leaf: alt?.leaf ?? CACTUS_GREENS[green],
      accent: alt?.accent ?? BLOOMS[petals], cream: GLAZES.Ivory, extra: sculpt.cactusFlower === "Star" ? GLAZES.Ivory : "#ffc032",
    },
  };
}

export const FLOWER_POTS = ["Vase", ...POTS] as const;
export const FLOWER_COLORS = { Ruby: "#cb243d", Pink: "#ff77a7", Lemon: "#ffcf23", Shell: "#ffbcc7", Apricot: "#ff815c", Iris: "#ae86de", Ivory: GLAZES.Ivory };
export const FLOWER_LEAVES = { Olive: "#577b3b", Spring: "#93bf43", Sage: "#76a879", Fern: "#41815b" };
export const FLOWERS = {
  rose: [
    { name: "Valentine", petals: "Ruby", leaf: "Olive", shell: GLAZES.Ivory, trim: "Ruby", count: 4, bloom: 30, height: 100, size: 100 },
    { name: "Blush", petals: "Shell", leaf: "Spring", shell: FLOWER_COLORS.Ruby, trim: "Ruby", count: 3, bloom: 15, height: 95, size: 95 },
    { name: "Sunset", petals: "Apricot", leaf: "Fern", shell: GLAZES.Ivory, trim: "Apricot", count: 5, bloom: 90, height: 85, size: 105 },
  ],
  tulip: [
    { name: "Candy", petals: "Pink", leaf: "Spring", shell: GLAZES.Ivory, trim: "Ivory", count: 5, bloom: 15, height: 100, size: 100 },
    { name: "Sunshine", petals: "Lemon", leaf: "Spring", shell: GLAZES.Ivory, trim: "Ivory", count: 6, bloom: 25, height: 105, size: 95 },
    { name: "Lilac", petals: "Iris", leaf: "Sage", shell: GLAZES.Ivory, trim: "Iris", count: 4, bloom: 75, height: 90, size: 100 },
  ],
} as const;
export type Flower = keyof typeof FLOWERS;
export const isFlower = (id?: string | null): id is Flower => id === "rose" || id === "tulip";

export function flowerPreset(id: Flower, look = 0) {
  const p = FLOWERS[id][look];
  return {
    name: p.name, image: `/options/flowers/${id}-${look}.webp`,
    sculpt: { flowerLook: look, pot: "Vase" as const, pebbles: false, petalCount: p.count,
      plantHeight: p.height, flowerSize: p.size, bloom: p.bloom },
    colors: { shell: p.shell, charm: p.shell, trim: FLOWER_COLORS[p.trim], accent: FLOWER_COLORS[p.petals],
      leaf: FLOWER_LEAVES[p.leaf], cream: GLAZES.Ivory, lid: "#995d3e" },
  };
}

const planter = { size: 39, lid: "#694237" };
export const PLANTS = {
  tulip: { size: 35, name: "Tulip", ...flowerPreset("tulip").colors, pot: "Vase", background: "#ffe5ec", elevation: 11 },
  cactus: { ...planter, name: "Cactus", ...cactusPreset("barrel").colors, pot: CACTI.barrel.pot, background: "#d9f3ea", elevation: 17 },
  rose: { size: 35, name: "Garden Rose", ...flowerPreset("rose").colors, pot: "Vase", background: "#ffe5d8", elevation: 19 },
  bamboo: { ...planter, name: "Lucky Bamboo", pot: "Faceted", shell: GLAZES.Jade, leaf: "#3d9653", accent: "#a8ce4a", background: "#e5f4d5", elevation: 15 },
  echeveria: { ...planter, name: "Echeveria", pot: "Fluted", shell: GLAZES.Lilac, leaf: "#4ca796", accent: "#98dabb", background: "#ede6ff", elevation: 33 },
  pricklypear: { ...planter, name: "Prickly Pear", pot: "Bowl", shell: GLAZES.Ivory, leaf: "#8ac451", accent: BLOOMS.Coral, background: "#ffedce", elevation: 16 },
} as const;
export type Plant = keyof typeof PLANTS;
export const isPlant = (id: string | null | undefined): id is Plant => !!id && Object.hasOwn(PLANTS, id);

export const STARTERS = {
  ...PLANTS,
  ...ICE_CREAMS,
  ...BURGERS,
  ...COLLECTIBLES,
  paw: { name: "Squishy Paw", size: 46, shell: "#fff1dd", lid: "#ff8ea8", background: "#ffe1eb" },
  cupcake: { name: "Cup Cakes", size: 48, shell: "#ff91b8", lid: "#efba76", background: "#ffe3ee" },
  macaron: { name: "Macaron", size: 38, shell: "#f48fb1", lid: "#f48fb1", background: "#ffe4d6" },
  egg: { name: "Sunny Egg", size: 39, shell: "#fffaf1", lid: "#ffbd16", background: "#fff0c2" },
  panic: { name: "Panic Button", size: 41, shell: "#303340", lid: "#ed3038", background: "#e3e9f6" },
  cat: { name: "Cat in a Box", size: 45, shell: "#cf925e", lid: "#ffb558", background: "#ffead9" },
  mushroom: { name: "Mushroom Buddy", size: 37, shell: "#fff1d4", lid: "#ee4854", background: "#dcf3e9" },
  star:  { name: "Puff Star", size: 54, shell: "#ed9a28", lid: "#ffce43", background: "#ffebd9" },
  bun:   { name: "Bao Bun", size: 48, shell: "#dda369", lid: "#fff1ce", background: "#dff2fc" },
  bunny: { name: "Bunny Pot", size: 48, shell: "#ff94a8", lid: "#fff9f4", background: "#ffe2eb" },
  latte: { name: "Café Latte", size: 44, shell: "#fff6e7", lid: "#c57941", background: "#ffe9d3" },
  cocoa: { name: "Hot Chocolate", size: 42, shell: "#df2036", lid: "#914e30", background: "#dff3f4" },
  heart: { name: "Sweet Heart", size: 48, shell: "#9571dd", lid: "#c6a7ff", background: "#efe5ff" },
  tree:  { name: "Snowy Pine", size: 62, shell: "#107955", lid: "#107955", background: "#d9f4e9" },
} as const;
export type Starter = keyof typeof STARTERS;
/** The cushioned shapes, built in lib/puffs.ts. */
export type Puff = "star" | "heart";
export const isPuff = (id: string | null | undefined): id is Puff => id === "star" || id === "heart";
export const STARTER_IDS = Object.keys(STARTERS) as Starter[];

// Group by subject in the gallery. The full registry above also supports
// opening saved Capybara Buddy, Fruit Turtle and Axolotl projects.
export const STARTER_GROUPS = [
  { heading: "Food & drinks", ids: ["burger", "bun", "egg", "latte", "cocoa", "icecream", "melted", "cupcake", "macaron"] },
  { heading: "Plants & nature", ids: ["tulip", "rose", "cactus", "pricklypear", "echeveria", "bamboo", "mushroom", "tree"] },
  { heading: "Animals & characters", ids: ["cat", "bunny", "frog", "duck", "paw", "ghost"] },
  { heading: "Shapes & buttons", ids: ["heart", "star", "panic"] },
] as const satisfies readonly { heading: string; ids: readonly Starter[] }[];

/** Y-up viewing angle shared by the studio and saved clicker previews. */
export function starterDirection(starter: Starter): [number, number, number] {
  return isPlant(starter) ? [.2, Math.tan(PLANTS[starter].elevation * Math.PI / 180), 1]
    : isIceCream(starter) ? [.17, Math.tan(ICE_CREAMS[starter].elevation * Math.PI / 180), 1]
    : isBurger(starter) ? [.17, Math.tan(BURGERS[starter].elevation * Math.PI / 180), 1]
    : isCollectible(starter) ? [.19, Math.tan(COLLECTIBLES[starter].elevation * Math.PI / 180), 1]
    : starter === "bun" || starter === "bunny" || starter === "cat" || starter === "mushroom" ? [0.17, 0.46, 1]
    : isPuff(starter) ? [.07, 1, .52]
    : starter === "cupcake" ? [.2, .56, 1]
    : starter === "macaron" ? [.22, .5, 1] : starter === "latte" ? [.21, .76, 1] : starter === "cocoa" ? [.19, .55, 1] : starter === "panic" ? [0.22, 1, 0.85] : [0.14, 1, 0.46];
}

export const EXPRESSIONS = ["Happy", "Sleepy", "Excited", "Grumpy", "Shy", "Silly", "Minimal", "None"] as const;
export const ICE_EXPRESSIONS = ["None", "Happy", "Sad", "Shocked", "Sleepy", "Excited", "Grumpy", "Silly"] as const;

export const MACARON_SHAPES = ["Round", "Heart"] as const;
// Whites, browns and reds are shared between the layers to save filaments.
export const BISCUITS = {
  Rose: "#f48fb1", Raspberry: "#ef5a68", Orange: "#ff9d3c", Lemon: "#fbe27a", Vanilla: "#fff6e4", Pistachio: "#a9d977",
  Mint: "#a6e3cf", "Blue sky": "#8ccdf2", Lavender: "#c3a6ea", Chocolate: "#8f5539", Caramel: "#dba263",
} as const;
export const CREAMS = ["Buttercream", "Ganache", "Jam", "Piped", "Raspberries", "Confetti"] as const;
export const CREAM_COLORS = {
  Vanilla: "#fff6e4", Strawberry: "#ffc2d6", Chocolate: "#552e1f", Pistachio: "#d3e6a6", Lemon: "#ffe98f", Blueberry: "#c3a6ea", Caramel: "#c07a36",
} as const;
export const JAMS = { Raspberry: "#d8264a", Blueberry: "#54307a", Apricot: "#f39a2d", Caramel: "#c07a36" } as const;
export const BERRIES = { Raspberry: "#d8264a", Blackberry: "#4a2f6b", Golden: "#f3b33d" } as const;
export const DRIZZLES = ["None", "Zigzag", "Stripes"] as const;
export const DRIZZLE_COLORS = { White: "#fff6e4", Chocolate: "#552e1f", Orange: "#ff7f1f", Pink: "#ff7fa8" } as const;
/** What lies on top, and the colour it comes in. Sprinkles and the cherry use the accents. */
export const GARNISHES = {
  None: null, Sprinkles: null, Nuts: "#b9853f", Cocoa: "#8a5632", "Gold leaf": "#c8942f", "Cream and cherry": null,
} as const;

type Macaron = {
  shape?: typeof MACARON_SHAPES[number]; biscuit: keyof typeof BISCUITS; lower?: keyof typeof BISCUITS;
  cream: typeof CREAMS[number]; creamColor: keyof typeof CREAM_COLORS; jam?: keyof typeof JAMS;
  drizzle?: typeof DRIZZLES[number]; drizzleColor?: keyof typeof DRIZZLE_COLORS; thick?: number; garnish?: keyof typeof GARNISHES;
};
export const MACARONS: Record<string, Macaron> = {
  "Rose confetti": { biscuit: "Rose", cream: "Buttercream", creamColor: "Vanilla", garnish: "Sprinkles" },
  Pistachio: { biscuit: "Pistachio", cream: "Buttercream", creamColor: "Pistachio", drizzle: "Zigzag", garnish: "Nuts" },
  "Vanilla cocoa": { biscuit: "Vanilla", cream: "Buttercream", creamColor: "Vanilla", garnish: "Cocoa" },
  "Double chocolate": { biscuit: "Chocolate", cream: "Ganache", creamColor: "Chocolate", drizzle: "Stripes", drizzleColor: "Chocolate" },
  "Golden lemon": { biscuit: "Lemon", cream: "Jam", creamColor: "Vanilla", jam: "Apricot", garnish: "Gold leaf" },
  "Orange cream": { biscuit: "Orange", cream: "Piped", creamColor: "Vanilla", drizzle: "Zigzag" },
  "Raspberry heart": { shape: "Heart", biscuit: "Rose", cream: "Raspberries", creamColor: "Vanilla", jam: "Raspberry", thick: 6.5 },
  "Blueberry jam": { biscuit: "Lavender", cream: "Jam", creamColor: "Vanilla", jam: "Blueberry", drizzle: "Stripes" },
  "Cherry sundae": { shape: "Heart", biscuit: "Rose", cream: "Piped", creamColor: "Vanilla", garnish: "Cream and cherry" },
  "Party time": { biscuit: "Blue sky", cream: "Confetti", creamColor: "Vanilla", drizzle: "Zigzag", garnish: "Sprinkles" },
};
/** Faces are light on a chocolate biscuit. */
export const biscuitInk = (biscuit: string) => biscuit === BISCUITS.Chocolate ? "#fff0cb" : "#302132";

/** The settings and colours of a macaron. Anything left out goes back to plain. */
export function bakeMacaron(m: Macaron): [Partial<SculptOptions>, Record<"lid" | "shell" | "charm" | "cream" | "extra" | "trim" | "detail", string> & { wafer?: string }] {
  const lower = BISCUITS[m.lower ?? m.biscuit], garnish = m.garnish ?? "None", color = GARNISHES[garnish];
  return [
    { biscuit: m.shape ?? "Round", cream: m.cream, filling: m.thick ?? 5.5, drizzle: m.drizzle ?? "None", garnish, face: "None" },
    { lid: BISCUITS[m.biscuit], shell: lower, charm: lower, cream: CREAM_COLORS[m.creamColor], extra: JAMS[m.jam ?? "Raspberry"],
      trim: DRIZZLE_COLORS[m.drizzleColor ?? "White"], detail: biscuitInk(BISCUITS[m.biscuit]), ...(color && { wafer: color }) },
  ];
}

/** Colours that would disappear against each other. */
const luma = (hex: string) => [1, 3, 5].reduce((sum, i, k) => sum + parseInt(hex.slice(i, i + 2), 16) * [.3, .59, .11][k], 0);
const apart = (a: string, b: string) => Math.abs(luma(a) - luma(b)) + [1, 3, 5].reduce((sum, i) => sum + Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)), 0) / 3;

/** How many filaments it takes, with the usual colours for cherries and sprinkles. */
export function macaronFilaments(m: Macaron) {
  const [, c] = bakeMacaron(m), red = JAMS.Raspberry, used = [c.lid, c.shell, c.cream];
  if (m.cream === "Jam" || m.cream === "Raspberries") used.push(c.extra);
  if (m.cream === "Confetti" || m.garnish === "Sprinkles") used.push(red, "yellow");
  if (m.garnish === "Cream and cherry") used.push(c.trim, red, "green");
  if (m.drizzle && m.drizzle !== "None") used.push(c.trim);
  if (c.wafer) used.push(c.wafer);
  return new Set(used).size;
}

/** A random macaron that four filaments can print, as many as one feeder holds. */
export function surpriseMacaron(random = Math.random): Macaron {
  for (let i = 0; ; i++) {
    const m = anyMacaron(random);
    if (macaronFilaments(m) <= 4 || i > 60) return m;
  }
}

/** Any mix in which the filling and icing stand out. */
function anyMacaron(random: () => number): Macaron {
  const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)];
  const names = <T extends object>(o: T) => Object.keys(o) as (keyof T)[];
  const biscuit = pick(names(BISCUITS)), color = BISCUITS[biscuit];
  const cream = pick(CREAMS), garnish = pick(names(GARNISHES)), whipped = garnish === "Cream and cherry";
  return {
    shape: random() < .35 ? "Heart" : "Round", biscuit,
    ...(random() < .25 && { lower: pick(names(BISCUITS)) }),
    cream, thick: cream === "Raspberries" ? 6.5 : pick([5, 5.5, 6, 6.5]),
    creamColor: pick(names(CREAM_COLORS).filter(c => apart(CREAM_COLORS[c], color) > 34)),
    jam: cream === "Raspberries" ? "Raspberry" : pick(names(JAMS)),
    // The whipped cream is made of the icing, and needs the room.
    drizzle: whipped ? "None" : pick(DRIZZLES),
    drizzleColor: whipped ? "White" : pick(names(DRIZZLE_COLORS).filter(c => apart(DRIZZLE_COLORS[c], color) > 34)),
    garnish,
  };
}

export const BREEDS = {
  Ginger: ["#ffb558", "#bd5a25", "Tabby", "Pointy"],
  Tuxedo: ["#475064", "#fff8ee", "Bicolour", "Pointy"],
  Calico: ["#fff6e6", "#ed8736", "Patches", "Pointy"],
  British: ["#9aa7c2", "#545f7c", "Solid", "Round"],
  Scottish: ["#e7c6a8", "#805749", "Tabby", "Folded"],
} as const;
export const CAPS = ["Round", "Wide", "Pointed", "Bell"] as const;
export const STEMS = ["Straight", "Tapered", "Chubby"] as const;
export const ACCESSORIES = ["None", "Flower", "Leaf", "Crown", "Bow"] as const;

export const WRAPPERS = ["Fluted", "Pleated", "Petal", "Smooth"] as const;
export const FROSTINGS = ["Swirl", "Rosette", "Cloud"] as const;
export const CAKE_TOPPERS = ["None", "Cherry", "Strawberry", "Raspberry", "Blueberries", "Cookie", "Heart", "Candy cane"] as const;
export const CAKE_EXTRAS = ["None", "Sprinkles", "Pearls", "Choc chips", "Stars"] as const;
export const ICING = { ...ICE_FLAVOURS, Vanilla: "#fff6e4", Strawberry: "#ff91b8", Raspberry: "#e72850", Cocoa: "#552e1f" };
export const CAKE_CANDY = { ...ICING, Indigo: "#5462c8", Lemon: "#ffce38" };
export const CAKES = { Golden: "#efba76", Vanilla: ICING.Vanilla, Chocolate: ICING.Chocolate, "Red velvet": "#ab3540", Matcha: ICING.Matcha };

export const PUFF_SHAPES = ["Classic", "Chubby", "Slender"] as const;
export const PUFF_TOPS = ["Soft", "Quilted", "Gem", "Ripple", "Layered"] as const;
export const PUFF_EDGES = ["None", "Stitches", "Pearls", "Rope"] as const;
export const PUFF_CHARMS = ["None", "Bow", "Crown", "Flower", "Star", "Heart", "Moon", "Plaster"] as const;
export const PUFF_BITS = ["None", "Dots", "Pearls", "Sprinkles", "Stars", "Hearts"] as const;
export const PUFF_SIDES = ["None", "Wings", "Rainbow"] as const;
export const PUFF_FACES = ["Happy", "Sleepy", "Joyful", "Wink", "Lovestruck", "Starry", "Excited", "Shy", "Grumpy", "Silly", "Minimal", "None"] as const;
export const PUFF_COLORS = {
  Cream: "#fff6e4", Butter: "#ffce43", Honey: "#ed9a28", Peach: "#ffb08a", Rose: "#ff8fb0", Cherry: "#e5344e", Lilac: "#c6a7ff", Grape: "#9571dd",
  Sky: "#7cc4f5", Aqua: "#3fbccb", Mint: "#7fd6b8", Night: "#3b4784", Cocoa: "#80483f",
} as const;

export interface SculptOptions extends DrinkOptions {
  puffShape: typeof PUFF_SHAPES[number];
  puffTop: typeof PUFF_TOPS[number];
  /** percent of the usual height, about 9 mm */
  puffHeight: number;
  puffEdge: typeof PUFF_EDGES[number];
  puffCharm: typeof PUFF_CHARMS[number];
  puffBits: typeof PUFF_BITS[number];
  puffSide: typeof PUFF_SIDES[number];
  faceSize: number;
  wrapper: typeof WRAPPERS[number];
  frosting: typeof FROSTINGS[number];
  icingHeight: number;
  cakeTopper: typeof CAKE_TOPPERS[number];
  cakeExtra: typeof CAKE_EXTRAS[number];
  pot: typeof CACTUS_POTS[number] | typeof FLOWER_POTS[number];
  flowerLook: number;
  petalCount: number;
  cactus: Cactus;
  playful: boolean;
  tufts: boolean;
  ribTwist: number;
  cactusFlower: typeof CACTUS_FLOWERS[number];
  flowerSize: number;
  sideFlower: boolean;
  pebbles: boolean;
  plantHeight: number;
  bloom: number;
  ribs: number;
  flowering: boolean;
  dots: boolean;
  shoots: number;
  pointed: boolean;
  face: typeof EXPRESSIONS[number] | typeof ICE_EXPRESSIONS[number] | typeof PUFF_FACES[number];
  cone: typeof CONES[number];
  scoop: typeof SCOOPS[number];
  sauce: typeof SAUCES[number];
  topping: typeof TOPPINGS[number];
  twoTone: boolean;
  dippedRim: boolean;
  jimmies: number;
  lean: number;
  patty: keyof typeof PATTIES;
  slices: keyof typeof SLICES;
  cheese: boolean;
  lettuce: boolean;
  pickles: boolean;
  seeds: number;
  animal: "Cat" | "Dog" | "Bear";
  pad: "Bean" | "Round" | "Heart";
  claws: boolean;
  filling: number;
  biscuit: typeof MACARON_SHAPES[number];
  cream: typeof CREAMS[number];
  drizzle: typeof DRIZZLES[number];
  garnish: keyof typeof GARNISHES;
  sprinkles: number;
  yolk: number;
  white: "Wavy" | "Flower" | "Round";
  pan: boolean;
  label: string;
  stripes: boolean;
  housing: "Square" | "Round" | "Hex";
  fur: "Solid" | "Tabby" | "Bicolour" | "Patches";
  ears: "Pointy" | "Round" | "Folded";
  cap: typeof CAPS[number];
  stem: typeof STEMS[number];
  height: number;
  spots: number;
  spotSize: number;
  accessory: typeof ACCESSORIES[number];
  magnet: boolean;
  topper: typeof TOPPERS[number];
  fruit: keyof typeof FRUITS;
  pattern: boolean;
  crown: boolean;
  cheeks: boolean;
  tongue: boolean;
  lotus: boolean;
  bubbles: number;
  water: number;
  hat: typeof HATS[number];
  bill: typeof BILLS[number];
  gills: typeof GILLS[number];
  freckles: boolean;
  pumpkin: boolean;
  glow: boolean;
}

export const DEFAULT_SCULPT: SculptOptions = {
  ...DEFAULT_DRINK,
  puffShape: "Classic", puffTop: "Soft", puffHeight: 100, puffEdge: "None", puffCharm: "None", puffBits: "None", puffSide: "None", faceSize: 100,
  wrapper: "Fluted", frosting: "Swirl", icingHeight: 100, cakeTopper: "None", cakeExtra: "None",
  flowerLook: 0, petalCount: 5,
  cactus: "barrel", playful: false, tufts: false, ribTwist: 0, cactusFlower: "Star", flowerSize: 100, sideFlower: false,
  pot: "Classic", pebbles: true, plantHeight: 100, bloom: 65, ribs: 10, flowering: true, dots: true, shoots: 3, pointed: false,
  face: "Happy", animal: "Cat", pad: "Bean", claws: false, filling: 5.5, sprinkles: 34,
  biscuit: "Round", cream: "Buttercream", drizzle: "None", garnish: "None",
  yolk: 90, white: "Wavy", pan: false, label: "", stripes: true, housing: "Square",
  fur: "Tabby", ears: "Pointy", cap: "Round", stem: "Chubby", height: 19,
  topper: "Orange", fruit: "Strawberry", pattern: true,
  crown: true, cheeks: true, tongue: false, lotus: true,
  bubbles: 9, water: 2, hat: "None", bill: "Smile",
  gills: "Feathery", freckles: true, pumpkin: true, glow: false,
  spots: 12, spotSize: 7.5, accessory: "None", magnet: false,
  cone: "Cake cone", scoop: "Soft serve", sauce: "None", topping: "None",
  twoTone: false, dippedRim: false, jimmies: 0, lean: 11,
  patty: "Beef", slices: "Tomato", cheese: true, lettuce: true, pickles: false, seeds: 28,
};

/** Each bakery look resets just the cupcake controls. Match colours across
 * the wrapper and icing so the default fits a four-spool printer. */
type Cupcake = Pick<SculptOptions, "wrapper" | "frosting" | "cakeTopper" | "cakeExtra"> & {
  cup: keyof typeof ICING; sponge: keyof typeof CAKES; first: keyof typeof ICING; second?: keyof typeof ICING;
  accent?: string; sprinkle?: string; leaf?: string; count?: number; height?: number;
};
export const CUPCAKES: Record<string, Cupcake> = {
  "Cherry swirl": { wrapper: "Fluted", cup: "Strawberry", sponge: "Golden", frosting: "Swirl", first: "Strawberry", second: "Vanilla",
    cakeTopper: "Cherry", cakeExtra: "Sprinkles", sprinkle: ICING.Vanilla, leaf: CAKES.Golden, count: 21 },
  "Berry cream": { wrapper: "Pleated", cup: "Strawberry", sponge: "Golden", frosting: "Cloud", first: "Vanilla",
    cakeTopper: "Raspberry", cakeExtra: "None" },
  "Choc chip": { wrapper: "Fluted", cup: "Vanilla", sponge: "Golden", frosting: "Rosette", first: "Vanilla",
    cakeTopper: "Cookie", cakeExtra: "Choc chips", count: 12, height: 85 },
  "Blueberry": { wrapper: "Petal", cup: "Vanilla", sponge: "Golden", frosting: "Rosette", first: "Blueberry",
    cakeTopper: "Blueberries", cakeExtra: "None", accent: CAKE_CANDY.Indigo },
  "Strawberry": { wrapper: "Fluted", cup: "Chocolate", sponge: "Chocolate", frosting: "Swirl", first: "Strawberry",
    cakeTopper: "Strawberry", cakeExtra: "None" },
  "Star candy": { wrapper: "Petal", cup: "Blueberry", sponge: "Vanilla", frosting: "Cloud", first: "Strawberry", second: "Blueberry",
    cakeTopper: "Heart", cakeExtra: "Stars", accent: ICING.Strawberry, sprinkle: CAKE_CANDY.Lemon, count: 11 },
  "Peppermint": { wrapper: "Pleated", cup: "Raspberry", sponge: "Chocolate", frosting: "Swirl", first: "Vanilla", second: "Raspberry",
    cakeTopper: "Candy cane", cakeExtra: "Pearls", sprinkle: ICING.Vanilla, height: 110 },
  "Mint cocoa": { wrapper: "Smooth", cup: "Cocoa", sponge: "Chocolate", frosting: "Rosette", first: "Mint", second: "Chocolate",
    cakeTopper: "None", cakeExtra: "Choc chips", count: 19 },
};
export function bakeCupcake(m: Cupcake) {
  const { wrapper, frosting, cakeTopper, cakeExtra } = m;
  return {
    sculpt: { wrapper, frosting, cakeTopper, cakeExtra, twoTone: !!m.second, icingHeight: m.height ?? 100, sprinkles: m.count ?? 26 },
    colors: { shell: ICING[m.cup], charm: ICING[m.cup], lid: CAKES[m.sponge], cream: ICING[m.first],
      extra: ICING[m.second ?? (m.first === "Vanilla" ? "Strawberry" : "Vanilla")],
      accent: m.accent ?? ICING.Raspberry, sprinkle: m.sprinkle ?? CAKE_CANDY.Lemon, leaf: m.leaf ?? "#65bd78",
      trim: ICING.Cocoa, wafer: CAKES.Golden, detail: m.accent ?? ICING.Raspberry },
  };
}

/** Complete looks for the star and the heart. Colours repeat within a look to save filaments. */
type PuffLook = {
  shape?: SculptOptions["puffShape"]; top?: SculptOptions["puffTop"]; height?: number; edge?: SculptOptions["puffEdge"]; charm?: SculptOptions["puffCharm"];
  bits?: SculptOptions["puffBits"]; count?: number; side?: SculptOptions["puffSide"]; rim?: boolean; face: typeof PUFF_FACES[number];
  body: keyof typeof PUFF_COLORS; button: keyof typeof PUFF_COLORS; second?: keyof typeof PUFF_COLORS; trim?: keyof typeof PUFF_COLORS;
  cheeks?: keyof typeof PUFF_COLORS; gold?: keyof typeof PUFF_COLORS; leaf?: keyof typeof PUFF_COLORS;
};
export const PUFF_LOOKS: Record<Puff, Record<string, PuffLook>> = {
  star: {
    Sunshine: { shape: "Chubby", edge: "Stitches", face: "Happy", body: "Honey", button: "Butter", gold: "Honey" },
    "Mint nap": { shape: "Chubby", face: "Sleepy", charm: "Flower", body: "Mint", button: "Mint", second: "Cream" },
    "Shooting star": { shape: "Chubby", side: "Rainbow", face: "Joyful", body: "Butter", button: "Butter", gold: "Cream", leaf: "Sky" },
    "Night light": { top: "Soft", bits: "Stars", count: 14, charm: "Moon", face: "Sleepy", body: "Night", button: "Night", second: "Butter" },
    Superstar: { shape: "Slender", top: "Gem", face: "Starry", rim: true, body: "Cherry", button: "Butter", trim: "Butter", cheeks: "Cherry" },
    "Candy star": { shape: "Chubby", top: "Layered", bits: "Sprinkles", count: 24, face: "Excited", body: "Rose", button: "Rose", second: "Cream", cheeks: "Cherry", gold: "Sky" },
    "Little angel": { shape: "Chubby", side: "Wings", edge: "Pearls", face: "Shy", body: "Sky", button: "Sky" },
    "Pillow fort": { shape: "Chubby", top: "Quilted", charm: "Bow", face: "Wink", body: "Grape", button: "Lilac", second: "Rose", gold: "Grape" },
  },
  heart: {
    "Sweet lilac": { edge: "Stitches", charm: "Bow", face: "Happy", body: "Grape", button: "Lilac", second: "Rose", gold: "Grape" },
    "Ocean nap": { shape: "Chubby", top: "Ripple", face: "Sleepy", body: "Aqua", button: "Aqua" },
    Lovestruck: { bits: "Hearts", count: 12, face: "Lovestruck", body: "Rose", button: "Cream", second: "Cherry", gold: "Rose", cheeks: "Cherry" },
    "Ruby gem": { top: "Gem", rim: true, face: "None", body: "Cherry", button: "Cherry", trim: "Butter", height: 90 },
    "Chocolate box": { shape: "Chubby", top: "Layered", edge: "Pearls", bits: "Sprinkles", count: 12, face: "Joyful", body: "Cocoa", button: "Cocoa", second: "Rose", gold: "Cream", cheeks: "Cherry" },
    "Angel heart": { side: "Wings", face: "Shy", charm: "Star", body: "Rose", button: "Rose", cheeks: "Cherry" },
    "Royal cushion": { top: "Quilted", edge: "Rope", charm: "Crown", face: "Wink", body: "Cherry", button: "Cherry", trim: "Butter", second: "Cream" },
    "Get well": { charm: "Plaster", face: "Grumpy", edge: "Stitches", body: "Peach", button: "Cream", second: "Peach", trim: "Peach" },
  },
};
/** Features are light on a dark button. */
export const puffInk = (button: string) => luma(button) < 100 ? PUFF_COLORS.Cream : "#302132";
export function bakePuff(m: PuffLook) {
  const p = PUFF_COLORS, shell = p[m.body], lid = p[m.button];
  return {
    sculpt: { puffShape: m.shape ?? "Classic", puffTop: m.top ?? "Soft", puffHeight: m.height ?? 100, puffEdge: m.edge ?? "None", puffCharm: m.charm ?? "None",
      puffBits: m.bits ?? "None", puffSide: m.side ?? "None", sprinkles: m.count ?? 16, rim: !!m.rim, face: m.face, faceSize: 100 } satisfies Partial<SculptOptions>,
    colors: { shell, charm: shell, lid, detail: puffInk(lid), extra: p[m.second ?? "Rose"], trim: p[m.trim ?? "Cream"], accent: p[m.cheeks ?? "Rose"],
      sprinkle: p[m.gold ?? "Butter"], cream: p.Cream, leaf: p[m.leaf ?? "Sky"] },
  };
}
/** A random look, in colours that stand out from each other. */
export function surprisePuff(random = Math.random) {
  const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)];
  const names = Object.keys(PUFF_COLORS) as (keyof typeof PUFF_COLORS)[];
  const button = pick(names), clear = (from: keyof typeof PUFF_COLORS) => names.filter(c => apart(PUFF_COLORS[c], PUFF_COLORS[from]) > 34);
  const bits = random() < .45 ? pick(PUFF_BITS) : "None";
  return bakePuff({
    shape: pick(PUFF_SHAPES), top: pick(PUFF_TOPS), height: pick([85, 100, 115]), edge: pick(PUFF_EDGES), bits, count: pick([10, 16, 24]),
    charm: random() < .6 ? pick(PUFF_CHARMS) : "None", side: random() < .25 ? pick(PUFF_SIDES) : "None", rim: random() < .3,
    face: pick(PUFF_FACES), body: random() < .5 ? button : pick(names), button, second: pick(clear(button)), trim: pick(clear(button)),
    cheeks: button === "Rose" || button === "Peach" ? "Cherry" : "Rose", gold: button === "Butter" || button === "Honey" ? "Cream" : "Butter",
  });
}
