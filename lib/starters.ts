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

export const EXPRESSIONS = ["Happy", "Sleepy", "Excited", "Grumpy", "Shy", "Silly", "Minimal", "None"] as const;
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
  face: typeof EXPRESSIONS[number];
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
};
