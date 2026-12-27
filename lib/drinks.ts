// The two menus use the same cup and colour controls. The moving tops have
// separate choices so changing the crockery never resets the drink.
export const CUPS = ["Teacup", "Classic", "Round", "Tall", "Ribbed", "Diner", "Petal", "Orb"] as const;
export const MUG_PATTERNS = ["Plain", "Stripes", "Ripple", "Drips", "Orbit", "Daisies", "Snowflakes", "Hearts"] as const;
export const HANDLES = ["Loop", "Pull", "Ribbon", "Square", "Ring", "Pearls", "None"] as const;
export const GARDEN_ART = ["Daisy", "Seedling", "Honeybee", "Hills", "Lotus", "Fern"] as const;
export const NIGHT_TOPS = ["Moon", "Star", "UFO", "Mushrooms", "Planet", "Galaxy"] as const;
export const gardenArt = (art: string): art is typeof GARDEN_ART[number] => GARDEN_ART.some(v => v === art);
export const nightTop = (top: string): top is typeof NIGHT_TOPS[number] => NIGHT_TOPS.some(v => v === top);

export const LATTE_ART = ["Rosetta", "Heart", "Tulip", "Plain", "Crema", "Dusting", "Lattice", "Beans", ...GARDEN_ART, "Panda", "Bear"] as const;
export const GARNISHES = ["None", "Shavings", "Chips", "Cinnamon", "Wafer", "Chocolate", "Swirl", "Choc & wafer", "Gingerbread", ...NIGHT_TOPS] as const;
export const PORCELAIN = {
  Oat: "#e8d2ad", Clay: "#c65b43", Slate: "#384751",
  Pine: "#187663", Indigo: "#424393", Apricot: "#ff9669", Iris: "#9878dc", Sun: "#ffbd38",
  Ivory: "#fff6e7", Sage: "#62b3a4", Jade: "#04866b", Cherry: "#df2036", Rose: "#ffabc1",
  Sky: "#80bbed", Midnight: "#304775", Cocoa: "#773b25", Honey: "#e7a43e", Lilac: "#b29cd9",
};
export const ROASTS = { Latte: "#c57941", Espresso: "#532b20", Caramel: "#da9958", Mocha: "#864524", Matcha: "#93ad59", Chai: "#ba7543" };
export const CHOCOLATES = { Milk: "#914e30", Dark: "#562919", Caramel: "#c67b41", Ruby: "#d86678", White: PORCELAIN.Ivory };
export const FOAM = { Cream: PORCELAIN.Ivory, Vanilla: "#ffe2b8", White: "#ffffff", Strawberry: PORCELAIN.Rose, Caramel: ROASTS.Caramel, Cocoa: PORCELAIN.Cocoa };

export type Drink = "latte" | "cocoa";
export const isDrink = (id?: string | null): id is Drink => id === "latte" || id === "cocoa";
export interface DrinkOptions {
  cup: typeof CUPS[number];
  handle: typeof HANDLES[number];
  leftHanded: boolean;
  handleReach: number;
  handleWidth: number;
  handleTrim: boolean;
  saucer: boolean;
  scallops: boolean;
  rim: boolean;
  mugPattern: typeof MUG_PATTERNS[number];
  latteArt: typeof LATTE_ART[number];
  crema: boolean;
  whip: boolean;
  mallows: number;
  cocoaTopper: typeof GARNISHES[number];
}
export const DEFAULT_DRINK: DrinkOptions = {
  cup: "Teacup", handle: "Loop", leftHanded: false, handleReach: 100, handleWidth: 100, handleTrim: false, saucer: false, scallops: false, rim: false, mugPattern: "Plain",
  latteArt: "Tulip", crema: false, whip: false, mallows: 0, cocoaTopper: "None",
};

type Glaze = keyof typeof PORCELAIN;
type Recipe = Partial<DrinkOptions> & {
  glaze: Glaze; colour: string; edge?: Glaze; print?: Glaze; plate?: Glaze; detail?: string; cream?: string; highlight?: Glaze;
};
export const CLASSIC_COFFEE = {
  "House latte": { handle: "Ribbon", glaze: "Ivory", colour: ROASTS.Latte, edge: "Pine", print: "Pine", saucer: true, latteArt: "Rosetta", mugPattern: "Stripes" },
  "Flat white": { handle: "Pull", glaze: "Sage", colour: ROASTS.Mocha, cup: "Round", latteArt: "Heart" },
  Espresso: { handle: "Ring", glaze: "Slate", colour: ROASTS.Espresso, cup: "Classic", latteArt: "Crema", cream: ROASTS.Caramel, crema: true },
  Cappuccino: { glaze: "Clay", colour: ROASTS.Mocha, cup: "Ribbed", latteArt: "Dusting", detail: ROASTS.Mocha },
  Macchiato: { glaze: "Oat", colour: ROASTS.Latte, cup: "Tall", latteArt: "Lattice", detail: ROASTS.Latte, handle: "Square" },
  Matcha: { glaze: "Ivory", colour: ROASTS.Matcha, cup: "Diner", latteArt: "Tulip", crema: true },
  "Double shot": { handle: "Ribbon", glaze: "Midnight", colour: ROASTS.Mocha, cup: "Teacup", latteArt: "Beans", cream: FOAM.Vanilla, detail: ROASTS.Espresso },
  "Long black": { glaze: "Ivory", colour: ROASTS.Espresso, cup: "Classic", latteArt: "Plain", handle: "Square" },
} satisfies Record<string, Recipe>;
export const CLASSIC_COCOA = {
  "House cocoa": { handle: "Pull", glaze: "Cherry", colour: CHOCOLATES.Milk, cup: "Diner", mugPattern: "Stripes", whip: true, cocoaTopper: "Shavings" },
  Marshmallow: { handle: "Loop", glaze: "Pine", colour: CHOCOLATES.Dark, cup: "Classic", mallows: 9 },
  "Dark cocoa": { handle: "Ring", glaze: "Midnight", colour: CHOCOLATES.Dark, cup: "Round" },
  Cinnamon: { handle: "Pull", glaze: "Oat", colour: CHOCOLATES.Milk, cup: "Ribbed", cocoaTopper: "Cinnamon", whip: true },
  "Wafer roll": { glaze: "Cocoa", colour: CHOCOLATES.Dark, cup: "Tall", handle: "Square", cocoaTopper: "Wafer", whip: true },
  "White cocoa": { handle: "Ribbon", glaze: "Sky", colour: CHOCOLATES.White, cup: "Teacup", cocoaTopper: "Chocolate", saucer: true },
  Caramel: { glaze: "Ivory", colour: CHOCOLATES.Dark, cup: "Classic", cocoaTopper: "Swirl", detail: CHOCOLATES.Caramel, edge: "Honey" },
  "Choc chip": { glaze: "Clay", colour: CHOCOLATES.Milk, cup: "Round", cocoaTopper: "Chips", mallows: 4 },
} satisfies Record<string, Recipe>;

export const COFFEE_MENU = {
  "Sun garden": { glaze: "Pine", colour: ROASTS.Mocha, edge: "Sun", cup: "Petal", saucer: true, scallops: true,
    latteArt: "Daisy", detail: ROASTS.Mocha, plate: "Ivory" },
  "First sprout": { glaze: "Ivory", colour: ROASTS.Espresso, edge: "Sage", cup: "Orb", mugPattern: "Ripple",
    latteArt: "Seedling", highlight: "Pine", crema: true, handle: "Pearls" },
  "Honey pot": { glaze: "Honey", colour: ROASTS.Espresso, cup: "Orb", mugPattern: "Daisies", print: "Ivory",
    latteArt: "Honeybee", highlight: "Honey", detail: ROASTS.Espresso },
  "Daybreak": { glaze: "Sky", colour: ROASTS.Mocha, latteArt: "Hills", edge: "Apricot", handle: "Square",
    cream: PORCELAIN.Ivory, highlight: "Apricot", mugPattern: "Ripple", print: "Ivory" },
  "Cherry bloom": { glaze: "Rose", colour: ROASTS.Matcha, cup: "Petal", latteArt: "Lotus", highlight: "Sun",
    cream: PORCELAIN.Rose, handle: "Pearls", leftHanded: true, crema: true },
  "Meadow": { glaze: "Pine", colour: ROASTS.Latte, edge: "Ivory", print: "Ivory", cup: "Tall", mugPattern: "Daisies",
    latteArt: "Fern", highlight: "Sage", handle: "Square" },
} satisfies Record<string, Recipe>;
export const COCOA_MENU = {
  "Moon nap": { glaze: "Indigo", colour: CHOCOLATES.Dark, edge: "Sun", cup: "Orb", mugPattern: "Orbit", print: "Sun",
    handle: "Pearls", cocoaTopper: "Moon" },
  "Star pillow": { glaze: "Lilac", colour: CHOCOLATES.Dark, cup: "Petal", cocoaTopper: "Star", mallows: 5, handle: "Loop" },
  "First contact": { glaze: "Sage", colour: CHOCOLATES.Dark, cup: "Classic", edge: "Sage", mugPattern: "Orbit", print: "Ivory",
    cocoaTopper: "UFO", highlight: "Sage", mallows: 3, handle: "Square" },
  "Fairy ring": { glaze: "Cherry", colour: CHOCOLATES.Dark, cup: "Orb", mugPattern: "Daisies", print: "Ivory",
    scallops: true, saucer: true, plate: "Ivory", cocoaTopper: "Mushrooms", highlight: "Cherry", mallows: 4 },
  "Stardust": { glaze: "Midnight", colour: CHOCOLATES.Dark, cup: "Tall", mugPattern: "Orbit", print: "Sun",
    cocoaTopper: "Galaxy", leftHanded: true },
  "Pink eclipse": { glaze: "Rose", colour: CHOCOLATES.Dark, cup: "Teacup", edge: "Iris", saucer: true, handle: "Pearls",
    cocoaTopper: "Planet", highlight: "Iris", mallows: 3 },
} satisfies Record<string, Recipe>;

export function pourDrink({ glaze, colour, edge, print = "Ivory", plate = glaze, highlight = "Sun", detail = CHOCOLATES.Dark, cream = FOAM.Cream, ...options }: Recipe) {
  const shell = PORCELAIN[glaze];
  return {
    sculpt: { ...DEFAULT_DRINK, ...options, rim: !!edge },
    colors: { shell, charm: shell, lid: colour, sprinkle: PORCELAIN[highlight], leaf: shell, cream, detail, trim: PORCELAIN[edge ?? "Honey"], accent: PORCELAIN[print],
      extra: PORCELAIN[plate], wafer: PORCELAIN.Ivory },
  };
}
