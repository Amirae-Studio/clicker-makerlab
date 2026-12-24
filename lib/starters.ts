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

export const CONES = ["Cake cone", "Waffle cone", "Sugar cone", "Waffle bowl", "Paper cup"] as const;
export const CONE_COLORS: Record<typeof CONES[number], string> = {
  "Cake cone": "#e2ab62", "Waffle cone": "#cf8b43", "Sugar cone": "#b9713a", "Waffle bowl": "#d99a50", "Paper cup": "#fff8f0",
};
export const SCOOPS = ["Soft serve", "Twist", "Scoop", "Double scoop", "Trio"] as const;
export const SAUCES = ["None", "Dipped", "Drizzle"] as const;
export const TOPPINGS = ["None", "Cherry", "Whip and cherry", "Strawberry", "Wafer roll", "Chocolate flake", "Cookie"] as const;
export const ICE_FLAVOURS = {
  Vanilla: "#fff3dc", Strawberry: "#ff9db8", Chocolate: "#7a4630", Mint: "#a5e3c4",
  Blueberry: "#a9a0ec", Mango: "#ffc043", Bubblegum: "#a9def0", Matcha: "#a9c46c",
} as const;
export const SAUCE_COLORS = { Chocolate: "#5b2f1f", Caramel: "#c9782b", Berry: "#c22750", White: "#fffaf0" } as const;

type Recipe = {
  cone: typeof CONES[number]; scoop: typeof SCOOPS[number]; first: keyof typeof ICE_FLAVOURS; second?: keyof typeof ICE_FLAVOURS; third?: keyof typeof ICE_FLAVOURS;
  twoTone?: boolean; sauce?: typeof SAUCES[number]; topping?: typeof TOPPINGS[number]; jimmies?: number; dippedRim?: boolean; face?: typeof ICE_EXPRESSIONS[number];
};
export const RECIPES: Record<string, Recipe> = {
  "Strawberry whip": { cone: "Cake cone", scoop: "Soft serve", first: "Strawberry", jimmies: 26 },
  "Choc-vanilla twist": { cone: "Waffle cone", scoop: "Twist", first: "Vanilla", second: "Chocolate", twoTone: true },
  "Classic vanilla": { cone: "Cake cone", scoop: "Soft serve", first: "Vanilla" },
  "Mint choc chip": { cone: "Waffle cone", scoop: "Scoop", first: "Mint", sauce: "Drizzle", topping: "Cookie", dippedRim: true },
  "Cherry double": { cone: "Sugar cone", scoop: "Double scoop", first: "Mint", second: "Strawberry", sauce: "Dipped", topping: "Cherry", jimmies: 20 },
  "Sundae bowl": { cone: "Waffle bowl", scoop: "Trio", first: "Strawberry", second: "Chocolate", third: "Vanilla", sauce: "Drizzle", topping: "Whip and cherry", jimmies: 16 },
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

export const STARTERS = {
  ...ICE_CREAMS,
  ...COLLECTIBLES,
  paw: { name: "Squishy Paw", size: 46, shell: "#fff1dd", lid: "#ff8ea8", background: "#ffe1eb" },
  macaron: { name: "Macaron", size: 44, shell: "#f995b0", lid: "#f995b0", background: "#ffe4d6" },
  egg: { name: "Sunny Egg", size: 39, shell: "#fffaf1", lid: "#ffbd16", background: "#fff0c2" },
  panic: { name: "Panic Button", size: 41, shell: "#303340", lid: "#ed3038", background: "#e3e9f6" },
  cat: { name: "Cat in a Box", size: 45, shell: "#cf925e", lid: "#ffb558", background: "#ffead9" },
  mushroom: { name: "Mushroom Buddy", size: 37, shell: "#fff1d4", lid: "#ee4854", background: "#dcf3e9" },
  star:  { name: "Puff Star", size: 54, shell: "#ed9a28", lid: "#ffce43", background: "#ffebd9" },
  bun:   { name: "Bao Bun", size: 48, shell: "#dda369", lid: "#fff1ce", background: "#dff2fc" },
  bunny: { name: "Bunny Pot", size: 48, shell: "#ff94a8", lid: "#fff9f4", background: "#ffe2eb" },
  latte: { name: "Café Latte", size: 51, shell: "#fffaf1", lid: "#bc7949", background: "#f5e5d8" },
  heart: { name: "Sweet Heart", size: 48, shell: "#9571dd", lid: "#c6a7ff", background: "#efe5ff" },
  tree:  { name: "Snowy Pine", size: 62, shell: "#107955", lid: "#107955", background: "#d9f4e9" },
} as const;
export type Starter = keyof typeof STARTERS;
export const STARTER_IDS = Object.keys(STARTERS) as Starter[];

/** Y-up viewing angle shared by the studio and saved clicker previews. */
export function starterDirection(starter: Starter): [number, number, number] {
  return isIceCream(starter) ? [.17, Math.tan(ICE_CREAMS[starter].elevation * Math.PI / 180), 1]
    : isCollectible(starter) ? [.19, Math.tan(COLLECTIBLES[starter].elevation * Math.PI / 180), 1]
    : starter === "bun" || starter === "bunny" || starter === "cat" || starter === "mushroom" ? [0.17, 0.46, 1]
    : starter === "macaron" ? [.18, .63, 1] : starter === "latte" ? [.32, .97, 1] : starter === "panic" ? [0.22, 1, 0.85] : [0.14, 1, 0.46];
}

export const EXPRESSIONS = ["Happy", "Sleepy", "Excited", "Grumpy", "Shy", "Silly", "Minimal", "None"] as const;
export const ICE_EXPRESSIONS = ["None", "Happy", "Sad", "Shocked", "Sleepy", "Excited", "Grumpy", "Silly"] as const;
export const FLAVOURS = {
  Strawberry: ["#f995b0", "#fff4da"], Pistachio: ["#9ac978", "#fff4da"],
  Blueberry: ["#aa91ed", "#f2dcff"], Lemon: ["#ffd45c", "#fff6dc"],
  Chocolate: ["#914e39", "#f2bd95"], "Blue sky": ["#69c6ee", "#fffaff"],
};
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

export interface SculptOptions {
  face: typeof EXPRESSIONS[number] | typeof ICE_EXPRESSIONS[number];
  cone: typeof CONES[number];
  scoop: typeof SCOOPS[number];
  sauce: typeof SAUCES[number];
  topping: typeof TOPPINGS[number];
  twoTone: boolean;
  dippedRim: boolean;
  jimmies: number;
  lean: number;
  animal: "Cat" | "Dog" | "Bear";
  pad: "Bean" | "Round" | "Heart";
  claws: boolean;
  filling: number;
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
  face: "Happy", animal: "Cat", pad: "Bean", claws: false, filling: 5, sprinkles: 12,
  yolk: 90, white: "Wavy", pan: false, label: "", stripes: true, housing: "Square",
  fur: "Tabby", ears: "Pointy", cap: "Round", stem: "Chubby", height: 19,
  topper: "Orange", fruit: "Strawberry", pattern: true,
  crown: true, cheeks: true, tongue: false, lotus: true,
  bubbles: 9, water: 2, hat: "None", bill: "Smile",
  gills: "Feathery", freckles: true, pumpkin: true, glow: false,
  spots: 12, spotSize: 7.5, accessory: "None", magnet: false,
  cone: "Cake cone", scoop: "Soft serve", sauce: "None", topping: "None",
  twoTone: false, dippedRim: false, jimmies: 0, lean: 11,
};
