export const STARTERS = {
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
}

export const DEFAULT_SCULPT: SculptOptions = {
  face: "Happy", animal: "Cat", pad: "Bean", claws: false, filling: 5, sprinkles: 12,
  yolk: 90, white: "Wavy", pan: false, label: "", stripes: true, housing: "Square",
  fur: "Tabby", ears: "Pointy", cap: "Round", stem: "Chubby", height: 19,
  spots: 12, spotSize: 7.5, accessory: "None", magnet: false,
};
