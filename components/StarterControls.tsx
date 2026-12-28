"use client";
import { Shuffle } from "lucide-react";
import { useState, type ReactNode } from "react";
import { applyChoice, bunColors, isChosen, pictureName, STARTER_MODELS } from "@/lib/starterModels";
import {
  PUFF_COLORS, puffInk, surprisePuff,
  CAKES, CAKE_CANDY, CAKE_EXTRAS, CAKE_TOPPERS, CUPCAKES, FROSTINGS, ICING, WRAPPERS, bakeCupcake,
  ACCESSORIES, BERRIES, BISCUITS, BLOOMS, BUNS, CACTI, CACTUS_FLOWERS, CACTUS_GREENS, CACTUS_POTS, CAPS, CHEESES, CONES, CONE_COLORS, CREAM_COLORS, DRIZZLE_COLORS,
  EXPRESSIONS, FLOWERS, FLOWER_COLORS, FLOWER_LEAVES, GLAZES, ICE_FLAVOURS, JAMS, PLANTS, POTS, SAUCES, SAUCE_COLORS, SCOOPS, STEMS, TOPPINGS, bakeMacaron,
  biscuitInk, cactusPreset, flowerPreset, isFlower, isPlant, surpriseMacaron, type Cactus, type SculptOptions, type Starter,
} from "@/lib/starters";
import { gardenArt, nightTop, PORCELAIN, ROASTS, CHOCOLATES, FOAM, type Drink } from "@/lib/drinks";
import type { Design } from "@/lib/types";
import type { SetD } from "./panels";
import { Btn, Label, ModelTile, Segmented, Slider, Swatches, TileGrid, Toggle, cx } from "./ui";

type Palette = Partial<Record<keyof Design["colors"], string>>;
const plant = { shell: "Pot", lid: "Soil", leaf: "Leaves" };
const bloom = { ...plant, leaf: "Stem and leaves", accent: "Petals", trim: "Vase rim" };
const cactus = { ...plant, leaf: "Cactus", accent: "Petals", cream: "Spines" };
const mug = { leaf: "Flower centres", sprinkle: "Sculpt colour", shell: "Glaze", trim: "Rim and saucer trim", extra: "Saucer", accent: "Decoration" };
const puff = { shell: "Shell", extra: "Second layer, accessory and confetti", trim: "Edge and rim", accent: "Cheeks and rainbow", sprinkle: "Gold details and confetti",
  cream: "Highlights, wings and pearls", leaf: "Inner rainbow stripe", detail: "Face" };
export const starterColours: Partial<Record<Starter, Palette>> = {
  tulip: { ...bloom, cream: "Flower centre" }, rose: bloom, cactus: { ...cactus, lid: "Soil or sand", extra: "Flower centre" },
  pricklypear: { ...cactus, cream: "Dots and centre" },
  bamboo: { ...plant, accent: "Stalks" },
  echeveria: { ...plant, leaf: "Outer leaves", accent: "Inner leaves" },
  icecream: { shell: "Cone", lid: "Ice cream", extra: "Second flavour", cream: "Whipped cream and highlights", trim: "Sauce and chocolate", accent: "Cherry, sprinkles and stripes", sprinkle: "More sprinkles", leaf: "Stalk and leaves", wafer: "Wafer roll", detail: "Face" },
  melted: { shell: "Ice cream", lid: "Cone", detail: "Face", accent: "Cheeks", cream: "Eye highlights" },
  burger: { lid: "Top bun", shell: "Bottom bun", trim: "Patty", extra: "Cheese", wafer: "Tomato, onion or pickles", leaf: "Lettuce", sprinkle: "Pickle slices", cream: "Sesame and eye highlights", detail: "Face", accent: "Cheeks" },
  capybara: { shell: "Fur", lid: "Topper", trim: "Muzzle and ears", detail: "Face", cream: "Highlights", accent: "Cheeks", extra: "Topper details" },
  turtle: { shell: "Turtle", lid: "Fruit", trim: "Rind and scales", extra: "Seeds and segments", detail: "Face", cream: "Highlights", accent: "Cheeks" },
  frog: { shell: "Lily pad", lid: "Frog", cream: "Eyes", detail: "Expression", accent: "Flower and blush", trim: "Crown and pollen", extra: "Jewel" },
  duck: { shell: "Bathtub", lid: "Duckling", trim: "Bill", extra: "Water", cream: "Foam and rim", detail: "Eyes", accent: "Cheeks" },
  axolotl: { shell: "Body", lid: "Head", trim: "Gills and freckles", accent: "Fronds and cheeks", detail: "Face", cream: "Highlights", extra: "Name" },
  ghost: { shell: "Base", lid: "Ghost", trim: "Hat and stem", cream: "Pumpkin and ribbon", detail: "Face", accent: "Cheeks", extra: "Buckle and stars" },
  paw: { shell: "Fur", lid: "Main pad", accent: "Toe beans", cream: "Claws" },
  latte: { ...mug, lid: "Coffee", cream: "Milk foam", detail: "Beans, face or stripes" },
  cocoa: { ...mug, lid: "Hot chocolate", cream: "Whipped cream", detail: "Topping", wafer: "Marshmallows and icing" },
  cupcake: { shell: "Wrapper", lid: "Cake", cream: "Frosting", extra: "Second frosting", accent: "Fruit or candy", leaf: "Leaves or stem",
    wafer: "Cookie", trim: "Chocolate", detail: "Sprinkles or pearls", sprinkle: "Second sugar colour, stars, stripes or seeds" },
  star: { ...puff, lid: "Star" }, heart: { ...puff, lid: "Heart" },
  macaron: { shell: "Lower biscuit", lid: "Upper biscuit", cream: "Filling and some sprinkles", extra: "Jam and berries", trim: "Drizzle and whipped cream", wafer: "Nuts, cocoa or gold leaf", accent: "Cherry, sprinkles and cheeks", sprinkle: "More sprinkles", leaf: "Cherry stalk", detail: "Face" },
  egg: { shell: "Egg white", lid: "Yolk", trim: "Pan", detail: "Face", accent: "Cheeks" },
  panic: { shell: "Housing", lid: "Button", cream: "Lettering and screws", accent: "Warning ring", detail: "Stripes and gasket" },
  cat: { shell: "Box", lid: "Fur", trim: "Markings", detail: "Face", accent: "Cheeks and ears", cream: "Lettering and tape" },
  mushroom: { shell: "Stem", lid: "Cap", cream: "Spots", detail: "Face and name", accent: "Cheeks", trim: "Accessory" },
};

const pick = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];
const colours = ["#ed4456", "#bb8ef7", "#ff933e", "#24b1a0", "#ee7aa7", "#6091e6"];
const tubs = { Sky: "#9dc5ff", Mint: "#82d4bd", Rose: "#f6a3c1", Lemon: "#f6cd65", Lilac: "#b7a2ef" };
const scoops = Object.keys(ICE_FLAVOURS) as (keyof typeof ICE_FLAVOURS)[];
const sauces = Object.keys(SAUCE_COLORS) as (keyof typeof SAUCE_COLORS)[];
const names = <T extends object>(o: T) => Object.keys(o) as (keyof T & string)[];

/** One part of a 3D clicker. */
export type StarterPart = { title: string; body: ReactNode };
export type StarterOptions = {
  /** complete looks to start from */
  looks?: StarterPart;
  /** mixes a random one */
  surprise?: () => void;
  parts: StarterPart[];
};

/*
 * Each kind of setting has its own look:
 *   changes the model    picture tiles of that model (lib/starterModels.ts)
 *   changes a colour     round swatches
 *   on or off, how much  switches and sliders
 */

function CactusPresets({ selected, playful, choose }: {
  selected: Cactus; playful: boolean; choose: (preset: ReturnType<typeof cactusPreset>) => void;
}) {
  const [showPlayful, setShowPlayful] = useState(playful);
  return <>
    <div role="group" aria-label="Cactus collection" className="flex gap-1 rounded-xl bg-sunk p-1">
      {["Classic", "Playful"].map((name, i) => <button key={name} type="button" aria-pressed={showPlayful === !!i}
        onClick={() => setShowPlayful(!!i)} className={cx("flex-1 rounded-lg py-1.5 text-xs font-semibold transition",
          showPlayful === !!i ? "bg-panel text-ink shadow-sm" : "text-muted hover:text-ink")}>{name}</button>)}
    </div>
    <TileGrid label="Cactus presets" count={6}>
      {names(CACTI).map(v => {
        const preset = cactusPreset(v, showPlayful);
        return <ModelTile key={v} image={preset.image} label={preset.name} active={selected === v && playful === showPlayful} onClick={() => choose(preset)} />;
      })}
    </TileGrid>
  </>;
}

function DrinkMenu({ id, d, set, models }: {
  id: Drink; d: Design; set: SetD; models: (key: string) => ReactNode;
}) {
  const sets = STARTER_MODELS[id]!;
  const [collection, select] = useState<"classics" | "menu">(() =>
    Object.keys(sets.menu.items).some(v => isChosen(d, sets.menu, v)) ? "menu" : "classics");
  const surprise = () => {
    const group = sets[collection];
    const choice = pick(Object.keys(group.items).filter(v => !isChosen(d, group, v)));
    set(prev => applyChoice(prev, group.items[choice]));
  };
  return <>
    <div className="flex items-center gap-2">
      <div className="flex-1">
        <Segmented value={collection} onChange={select} options={[
          { id: "classics", label: "Classics" }, { id: "menu", label: id === "latte" ? "Garden" : "Night sky" },
        ]} />
      </div>
      <Btn onClick={surprise} title="Surprise me"><Shuffle className="size-3.5" /><span className="sr-only">Surprise me</span></Btn>
    </div>
    {models(collection)}
  </>;
}

/** What can be changed on a 3D clicker, part by part. */
export function starterOptions(d: Design, set: SetD): StarterOptions {
  const id = d.starter, s = d.sculpt, c = d.colors;
  const update = (options: Partial<SculptOptions>, colors?: Partial<Design["colors"]>) => set(prev => applyChoice(prev, { sculpt: options, colors }));
  /** Picture tiles for one set of STARTER_MODELS. Without a label, the heading above already says what it is. */
  const models = (key: string, label?: string) => {
    const all = STARTER_MODELS[id!]![key], items = names(all.items);
    return <div>
      {label && <div className="mb-1.5"><Label>{label}</Label></div>}
      <TileGrid label={label ?? key} count={items.length}>
        {items.map(v => <ModelTile key={v} image={`/options/${pictureName(id!, key, v)}.webp`} label={v} active={isChosen(d, all, v)}
          onClick={() => set(prev => applyChoice(prev, all.items[v]))} />)}
      </TileGrid>
    </div>;
  };
  const tint = <T extends string>(label: string, colors: Record<T, string>, key: keyof Design["colors"], also?: (v: string) => Partial<Design["colors"]>) =>
    <Swatches label={label} colors={colors} value={c[key]} onChange={v => update({}, { [key]: colors[v], ...also?.(colors[v]) })} />;
  /** The keychain loop follows the shell. */
  const withLoop = (charm: string) => ({ charm });
  const face = (more?: ReactNode): StarterPart => ({ title: "Face", body: <>{models("face")}{more}</> });
  const text = (title: string): StarterPart => ({
    title,
    body: <input type="text" maxLength={8} value={s.label} placeholder="A–Z, 0–9, ! ? -"
      aria-label={title} onChange={e => update({ label: e.target.value.toUpperCase().replace(/[^A-Z0-9 !?-]/g, "") })}
      className="w-full rounded-xl border border-line bg-sunk px-3 py-2 text-sm font-bold tracking-wide text-ink focus:border-accent focus:outline-none" />,
  });
  if (isPlant(id)) {
    const pear = id === "pricklypear";
    const flower = isFlower(id);
    const potColors = (shell: string) => ({ shell, charm: shell });
    const pot: StarterPart = { title: "Pot", body: <>
      {models("pot")}
      {tint("Glaze", GLAZES, "shell", withLoop)}
      {flower && s.pot === "Vase" && tint("Rim", FLOWER_COLORS, "trim")}
      {id === "cactus" ? models("soil", "Surface") : <Toggle label="Pebbles" checked={s.pebbles} onChange={pebbles => update({ pebbles })} />}
    </> };
    if (flower) {
      const presets = FLOWERS[id].map((_, i) => flowerPreset(id, i));
      const choose = (preset: typeof presets[number]) => update(preset.sculpt, preset.colors);
      const defaults = presets[s.flowerLook].sculpt;
      return {
        looks: { title: PLANTS[id].name + " presets", body:
          <TileGrid label={PLANTS[id].name + " presets"} count={presets.length}>
            {presets.map((preset, i) => <ModelTile key={preset.name} image={preset.image} label={preset.name} active={s.flowerLook === i} onClick={() => choose(preset)} />)}
          </TileGrid> },
        surprise: () => choose(pick(presets.filter((_, i) => i !== s.flowerLook))),
        parts: [
          { title: "Bloom", body: <>
            {tint("Petal colour", FLOWER_COLORS, "accent")}
            <Slider label={id === "rose" ? "Outer petals" : "Petals"} min={3} max={6} def={defaults.petalCount}
              value={s.petalCount} onChange={petalCount => update({ petalCount })} />
            <Slider label="Opening" unit="%" min={0} max={100} step={5} def={defaults.bloom}
              value={s.bloom} onChange={bloom => update({ bloom })} />
            <Slider label="Bloom size" unit="%" min={70} max={130} step={5} def={defaults.flowerSize}
              value={s.flowerSize} onChange={flowerSize => update({ flowerSize })} />
          </> },
          { title: "Stem and leaves", body: <>
            {tint("Leaf colour", FLOWER_LEAVES, "leaf")}
            <Slider label="Stem height" unit="%" min={75} max={125} step={5} def={defaults.plantHeight}
              value={s.plantHeight} onChange={plantHeight => update({ plantHeight })} />
          </> },
          pot,
        ],
      };
    }
    if (id === "cactus") {
      const varieties = names(CACTI);
      return {
        looks: { title: "Cactus presets", body:
          <CactusPresets key={String(s.playful)} selected={s.cactus} playful={s.playful} choose={v => update(v.sculpt, v.colors)} /> },
        surprise: () => {
          const preset = cactusPreset(pick(varieties.filter(v => v !== s.cactus)), Math.random() < .5);
          update({ ...preset.sculpt, dots: Math.random() < .65, tufts: Math.random() < .45, flowering: Math.random() < .7,
            cactusFlower: pick(CACTUS_FLOWERS), sideFlower: Math.random() < .3, pot: pick(CACTUS_POTS), ribTwist: pick([0, 0, -30, 30]) },
          { ...preset.colors, ...potColors(pick(Object.values(GLAZES))), leaf: pick(Object.values(CACTUS_GREENS)), accent: pick(Object.values(BLOOMS)) });
        },
        parts: [
          { title: "Body", body: <>
            {models("spines", "Spines")}
            {tint("Cactus colour", CACTUS_GREENS, "leaf")}
            <Slider label="Plant height" unit="%" min={75} max={125} step={5} def={100} value={s.plantHeight} onChange={plantHeight => update({ plantHeight })} />
            {s.cactus !== "ears" && <>
              <Slider label={s.cactus === "cushion" ? "Columns" : "Ribs"} min={6} max={14} def={CACTI[s.cactus].ribs}
                value={s.ribs} onChange={ribs => update({ ribs })} />
              <Slider label="Twist" unit="°" min={-45} max={45} step={5} def={0} value={s.ribTwist} onChange={ribTwist => update({ ribTwist })} />
            </>}
          </> },
          { title: "Flower", body: <>
            {models("flower")}
            {s.flowering && <>
              {tint("Petals", BLOOMS, "accent")}
              {models("place", "Position")}
              <Slider label="Flower size" unit="%" min={70} max={130} step={5} def={100} value={s.flowerSize} onChange={flowerSize => update({ flowerSize })} />
            </>}
          </> },
          pot,
        ],
      };
    }
    return {
      surprise: () => update({
        pot: pick(POTS), plantHeight: pick([80, 95, 110, 125]), bloom: pick([10, 45, 90]),
        shoots: pick([1, 2, 3]), pointed: Math.random() < .5, ribs: pick([7, 9, 12, 14]),
        flowering: Math.random() < .75, dots: Math.random() < .75,
      }, { ...potColors(pick(Object.values(GLAZES))), ...(pear && { accent: pick(Object.values(BLOOMS)) }) }),
      parts: [
        { title: "Plant", body: <>
          {id === "echeveria" && models("leaf", "Leaf shape")}
          <Slider label="Plant height" unit="%" min={75} max={125} step={5} def={100} value={s.plantHeight} onChange={plantHeight => update({ plantHeight })} />
          {(id === "bamboo" || pear) && <Slider label={id === "bamboo" ? "Stalks" : "Upper pads"} min={1} max={3} def={3} value={s.shoots} onChange={shoots => update({ shoots })} />}
          {pear && <>
            <Toggle label="Spine dots" checked={s.dots} onChange={dots => update({ dots })} />
            <Toggle label="Flower" checked={s.flowering} onChange={flowering => update({ flowering })} />
            {s.flowering && tint("Petals", BLOOMS, "accent")}
          </>}
        </> },
        pot,
      ],
    };
  }
  switch (id) {
    case "icecream": {
      const double = s.scoop === "Double scoop";
      const piped = s.scoop === "Soft serve" || s.scoop === "Twist";
      return {
        looks: { title: "Recipes", body: models("recipe") },
        surprise: () => {
          const scoop = pick(SCOOPS), cone = pick(CONES), [first, second] = [...scoops].sort(() => Math.random() - .5);
          update({
            scoop, cone, twoTone: Math.random() < .5, sauce: pick(SAUCES), topping: pick(TOPPINGS), dippedRim: Math.random() < .3,
            jimmies: pick([0, 0, 16, 28, 40]), face: pick(["None", "None", "Happy", "Sleepy", "Excited", "Silly"] as const),
          }, {
            shell: CONE_COLORS[cone], charm: CONE_COLORS[cone], lid: ICE_FLAVOURS[first], extra: ICE_FLAVOURS[second],
            cream: "#fffaf0", trim: SAUCE_COLORS[pick(sauces)],
          });
        },
        parts: [
          { title: "Ice cream", body: <>
            {models("scoop")}
            {tint(double ? "Bottom flavour" : "Flavour", ICE_FLAVOURS, "lid")}
            {piped && <Toggle label="Two-flavour swirl" checked={s.twoTone} onChange={twoTone => update({ twoTone })} />}
            {(double || (piped && s.twoTone)) && tint(double ? "Top flavour" : "Second flavour", ICE_FLAVOURS, "extra")}
          </> },
          { title: "Cone", body: models("cone") },
          { title: "Sauce", body: <>
            {models("sauce")}
            <Toggle label="Dip the cone's rim too" checked={s.dippedRim} onChange={dippedRim => update({ dippedRim })} />
            {(s.sauce !== "None" || s.dippedRim) && tint("Sauce flavour", SAUCE_COLORS, "trim")}
          </> },
          { title: "Toppings", body: <>
            {models("topping")}
            <Slider label="Sprinkles" value={s.jimmies} min={0} max={60} step={1} def={26} onChange={n => update({ jimmies: Math.round(n) })} />
          </> },
          face(),
        ],
      };
    }
    case "melted": return { parts: [
      { title: "Cone", body: <>
        {models("cone")}
        <Slider label="Cone lean" unit="°" value={s.lean} min={0} max={16} step={1} def={11} onChange={lean => update({ lean })} />
      </> },
      { title: "Ice cream", body: tint("Flavour", ICE_FLAVOURS, "shell", withLoop) },
      face(),
    ] };
    case "burger": return {
      looks: { title: "Menu", body: models("menu") },
      parts: [
        { title: "Bun", body: <>
          <Swatches label="Bake" colors={BUNS} value={c.lid === c.shell ? c.lid : ""} onChange={v => update({}, bunColors(v))} />
          <Slider label="Sesame seeds" value={s.seeds} min={0} max={48} step={1} def={28} onChange={n => update({ seeds: Math.round(n) })} />
        </> },
        { title: "Patty", body: <>
          {models("patty")}
          <Toggle label="Cheese" checked={s.cheese} onChange={cheese => update({ cheese })} />
          {s.cheese && tint("Cheese slice", CHEESES, "extra")}
        </> },
        { title: "Salad", body: <>
          {models("slices")}
          <Toggle label="Lettuce" checked={s.lettuce} onChange={lettuce => update({ lettuce })} />
          <Toggle label="Pickles peeking out" checked={s.pickles} onChange={pickles => update({ pickles })} />
        </> },
        face(s.face !== "None" && <Toggle label="Rosy cheeks" checked={s.cheeks} onChange={cheeks => update({ cheeks })} />),
      ],
    };
    case "capybara": return { parts: [{ title: "Topper", body: models("topper") }, face()] };
    case "turtle": return { parts: [
      { title: "Fruit shell", body: <>
        {models("fruit")}
        <Toggle label="Shell pattern" checked={s.pattern} onChange={pattern => update({ pattern })} />
      </> },
      face(),
    ] };
    case "frog": return { parts: [
      face(<>
        <Toggle label="Rosy cheeks" checked={s.cheeks} onChange={cheeks => update({ cheeks })} />
        <Toggle label="Tongue" checked={s.tongue} onChange={tongue => update({ tongue })} />
      </>),
      { title: "Crown and flower", body: <>
        <Toggle label="Crown" checked={s.crown} onChange={crown => update({ crown })} />
        <Toggle label="Lily flower" checked={s.lotus} onChange={lotus => update({ lotus })} />
      </> },
    ] };
    case "duck": return { parts: [
      { title: "Hat", body: models("hat") },
      { title: "Bill", body: models("bill") },
      { title: "Bathtub", body: <>
        {tint("Tub colour", tubs, "shell", withLoop)}
        <Slider label="Bubbles" min={0} max={16} value={s.bubbles} def={9} onChange={bubbles => update({ bubbles })} />
        <Slider label="Water level" min={1} max={4} step={.25} unit="mm" def={2} value={s.water} onChange={water => update({ water })} />
      </> },
    ] };
    case "axolotl": return { parts: [
      { title: "Gills", body: <>
        {models("gills")}
        <Toggle label="Freckles" checked={s.freckles} onChange={freckles => update({ freckles })} />
      </> },
      face(),
      text("Name on the front"),
    ] };
    case "ghost": return { parts: [
      { title: "Hat", body: <>
        {models("hat")}
        <Toggle label="Little pumpkin beside it" checked={s.pumpkin} onChange={pumpkin => update({ pumpkin })} />
      </> },
      face(),
      { title: "Glow in the dark", body: <>
        <Toggle label="Preview the glow" checked={s.glow} onChange={glow => update({ glow })} />
        <p className="text-xs text-ink-2">Use glow-in-the-dark filament for the ghost body when printing.</p>
      </> },
    ] };
    case "paw": return { parts: [
      { title: "Animal", body: <>
        {models("animal")}
        <Toggle label="Claws" checked={s.claws} onChange={claws => update({ claws })} />
      </> },
      { title: "Main pad", body: models("pad") },
    ] };
    case "latte":
    case "cocoa": {
      const coffee = id === "latte";
      return {
        looks: { title: "Menu", body: <DrinkMenu id={id} d={d} set={set} models={models} /> },
        parts: [
          coffee ? { title: "Latte art", body: <>
            {models("art")}
            <Toggle label="Foam bubbles" checked={s.crema} onChange={crema => update({ crema })} />
            {tint("Coffee", ROASTS, "lid")}
            {(s.latteArt !== "Plain" || s.crema) && tint("Milk foam", FOAM, "cream")}
            {["Dusting", "Lattice"].includes(s.latteArt) && tint(s.latteArt === "Dusting" ? "Dusting" : "Drizzle", CHOCOLATES, "detail")}
            {gardenArt(s.latteArt) && tint("Sculpt colour", PORCELAIN, "sprinkle")}
            {["Beans", "Bear", "Panda", "Daisy", "Honeybee"].includes(s.latteArt) && tint(s.latteArt === "Beans" ? "Beans" : "Face and details", CHOCOLATES, "detail")}
          </> } : { title: "Toppings", body: <>
            {models("topper")}
            <Toggle label="Whipped cream" checked={s.whip} onChange={whip => update({ whip })} />
            <Slider label="Marshmallows" min={0} max={14} step={1} def={4} value={s.mallows} onChange={mallows => update({ mallows })} />
            {tint("Hot chocolate", CHOCOLATES, "lid")}
            {(s.whip || nightTop(s.cocoaTopper)) && tint(nightTop(s.cocoaTopper) ? "Foam and details" : "Whipped cream", FOAM, "cream")}
            {nightTop(s.cocoaTopper) && tint("Sculpt colour", PORCELAIN, "sprinkle")}
            {!["None", "Mushrooms", "Planet", "Galaxy"].includes(s.cocoaTopper) && tint(nightTop(s.cocoaTopper) ? "Face" : "Topping colour", CHOCOLATES, "detail")}
            {(s.mallows > 0 || ["Gingerbread", "Wafer", "Choc & wafer"].includes(s.cocoaTopper)) && tint("Marshmallows and icing", FOAM, "wafer")}
          </> },
          { title: "Cup and saucer", body: <>
            {models("cup")}
            {tint("Glaze", PORCELAIN, "shell", withLoop)}
            <Toggle label="Built-in saucer" checked={s.saucer} onChange={saucer => update({ saucer })} />
            {s.saucer && <>
              <Toggle label="Scalloped edge" checked={s.scallops} onChange={scallops => update({ scallops })} />
              {tint("Saucer", PORCELAIN, "extra")}
            </>}
          </> },
          { title: "Handle", body: <>
            {models("handle")}
            {s.handle !== "None" && <>
              <Slider label="Reach" unit="%" min={80} max={125} step={5} def={100} value={s.handleReach} onChange={handleReach => update({ handleReach })} />
              <Slider label="Grip width" unit="%" min={80} max={130} step={5} def={100} value={s.handleWidth} onChange={handleWidth => update({ handleWidth })} />
              <Toggle label="Handle on left" checked={s.leftHanded} onChange={leftHanded => update({ leftHanded })} />
              <Toggle label="Use trim colour" checked={s.handleTrim} onChange={handleTrim => update({ handleTrim })} />
              {s.handleTrim && tint("Trim colour", PORCELAIN, "trim")}
            </>}
          </> },
          { title: "Decoration", body: <>
            {models("pattern")}
            {s.mugPattern !== "Plain" && tint("Decoration colour", PORCELAIN, "accent")}
            {s.mugPattern === "Daisies" && tint("Flower centres", PORCELAIN, "leaf")}
            <Toggle label="Coloured rim" checked={s.rim} onChange={rim => update({ rim })} />
            {s.rim && tint(s.saucer ? "Rim and saucer trim" : "Rim", PORCELAIN, "trim")}
          </> },
        ],
      };
    }
    case "cupcake": return {
      looks: { title: "Flavours", body: models("flavour") },
      surprise: () => {
        const recipe = pick(Object.values(CUPCAKES)), cakeTopper = pick(CAKE_TOPPERS);
        const choice = bakeCupcake({ ...recipe, cakeTopper, wrapper: pick(WRAPPERS), frosting: pick(FROSTINGS),
          cakeExtra: pick(CAKE_EXTRAS), accent: cakeTopper === "Blueberries" ? CAKE_CANDY.Indigo : ICING.Raspberry, leaf: "#65bd78" });
        update(choice.sculpt, choice.colors);
      },
      parts: [
        { title: "Wrapper", body: <>
          {models("wrapper")}
          {tint("Wrapper colour", ICING, "shell", withLoop)}
          {tint("Cake", CAKES, "lid")}
        </> },
        { title: "Frosting", body: <>
          {models("frosting")}
          {tint("Flavour", ICING, "cream")}
          <Toggle label="Dual frosting" checked={s.twoTone} onChange={twoTone => update({ twoTone })} />
          {s.twoTone && tint("Second flavour", ICING, "extra")}
          <Slider label="Frosting height" unit="%" min={70} max={135} step={5} def={100} value={s.icingHeight} onChange={icingHeight => update({ icingHeight })} />
        </> },
        { title: "Toppings", body: <>
          {models("topper")}
          {s.cakeTopper === "Cookie" ? tint("Cookie", CAKES, "wafer") : s.cakeTopper !== "None" && tint("Topping colour", CAKE_CANDY, "accent")}
          {models("extras", "Finishing touches")}
          {(s.cakeExtra === "Sprinkles" || s.cakeExtra === "Pearls") && tint("First colour", CAKE_CANDY, "detail")}
          {s.cakeExtra === "Choc chips" ? tint("Chocolate", ICING, "trim") : s.cakeExtra !== "None" && tint(s.cakeExtra === "Stars" ? "Stars" : "Second colour", CAKE_CANDY, "sprinkle")}
          {s.cakeExtra !== "None" && <Slider label="Amount" min={4} max={28} step={1} def={21} value={s.sprinkles} onChange={sprinkles => update({ sprinkles })} />}
        </> },
      ],
    };
    case "macaron": return {
      looks: { title: "Flavours", body: models("flavour") },
      surprise: () => update(...bakeMacaron(surpriseMacaron())),
      parts: [
        { title: "Biscuits", body: <>
          {models("biscuit")}
          {tint("Upper biscuit", BISCUITS, "lid", v => ({ detail: biscuitInk(v), ...(c.shell === c.lid && { shell: v, charm: v }) }))}
          {tint("Lower biscuit", BISCUITS, "shell", withLoop)}
        </> },
        { title: "Filling", body: <>
          {models("cream")}
          {tint("Flavour", CREAM_COLORS, "cream")}
          {s.cream === "Jam" && tint("Jam", JAMS, "extra")}
          {s.cream === "Raspberries" && tint("Berries", BERRIES, "extra")}
          <Slider label="Thickness" unit="mm" value={s.filling} min={4.5} max={8} step={.5} def={5.5} onChange={filling => update({ filling })} />
        </> },
        { title: "On top", body: <>
          {models("garnish")}
          {s.garnish === "Sprinkles" && <Slider label="Sprinkles" value={s.sprinkles} min={4} max={60} step={1} def={34} onChange={n => update({ sprinkles: Math.round(n) })} />}
          {models("drizzle", "Drizzle")}
          {(s.drizzle !== "None" || s.garnish === "Cream and cherry") && tint(s.drizzle === "None" ? "Whipped cream" : "Drizzle colour", DRIZZLE_COLORS, "trim")}
        </> },
        face(),
      ],
    };
    case "star": case "heart": {
      const layered = s.puffTop === "Layered", second = s.puffCharm !== "None" && s.puffCharm !== "Moon" && s.puffCharm !== "Star";
      return {
        looks: { title: "Looks", body: models("look") },
        surprise: () => { const v = surprisePuff(); update(v.sculpt, v.colors); },
        parts: [
          { title: "Shape", body: <>
            {models("shape")}
            {tint(id === "star" ? "Star colour" : "Heart colour", PUFF_COLORS, "lid", v => ({ detail: puffInk(v) }))}
            {tint("Shell colour", PUFF_COLORS, "shell", withLoop)}
            <Toggle label="Coloured rim" checked={s.rim} onChange={rim => update({ rim })} />
          </> },
          { title: "Top", body: <>
            {models("top")}
            {layered && tint("Upper layer", PUFF_COLORS, "extra")}
            <Slider label="Puffiness" unit="%" min={60} max={180} step={5} def={100} value={s.puffHeight} onChange={puffHeight => update({ puffHeight })} />
          </> },
          face(s.face !== "None" && <>
            {tint("Cheeks", PUFF_COLORS, "accent")}
            <Slider label="Face size" unit="%" min={70} max={130} step={5} def={100} value={s.faceSize} onChange={faceSize => update({ faceSize })} />
          </>),
          { title: "Edge", body: <>
            {models("edge")}
            {(s.puffEdge !== "None" || s.rim) && tint(s.puffEdge === "None" ? "Rim colour" : s.rim ? "Edge and rim colour" : "Edge colour", PUFF_COLORS, "trim")}
          </> },
          { title: "Accessory", body: <>
            {models("charm")}
            {second && !layered && tint("Accessory colour", PUFF_COLORS, "extra")}
            {(s.puffCharm === "Crown" || s.puffCharm === "Moon" || s.puffCharm === "Star") && tint(s.puffCharm + " colour", PUFF_COLORS, "sprinkle")}
          </> },
          { title: "Confetti", body: <>
            {models("bits")}
            {s.puffBits !== "None" && <Slider label="How many" min={4} max={40} def={16} value={s.sprinkles} onChange={n => update({ sprinkles: Math.round(n) })} />}
          </> },
          { title: "Beside it", body: models("side") },
        ],
      };
    }
    case "egg": return { parts: [
      { title: "Egg white", body: <>
        {models("white")}
        <Slider label="Yolk size" unit="%" value={s.yolk} min={65} max={100} def={90} onChange={yolk => update({ yolk })} />
        <Toggle label="Frying pan" checked={s.pan} onChange={pan => update({ pan })} />
      </> },
      face(),
    ] };
    case "panic": return { parts: [
      text("Button text"),
      { title: "Housing", body: <>
        {models("housing")}
        <Toggle label="Hazard stripes" checked={s.stripes} onChange={stripes => update({ stripes })} />
      </> },
    ] };
    case "cat": return {
      looks: { title: "Breed", body: models("breed") },
      parts: [{ title: "Fur pattern", body: models("fur") }, { title: "Ears", body: models("ears") }, face(), text("Box text")],
    };
    case "mushroom": return {
      surprise: () => update({
        cap: pick(CAPS), stem: pick(STEMS), accessory: pick(ACCESSORIES), face: pick(EXPRESSIONS),
        spots: Math.floor(Math.random() * 21), spotSize: pick([3, 4, 5, 6, 7]), height: pick([12, 15, 18, 21, 24]),
      }, { lid: pick(colours.filter(v => v !== c.lid)), trim: pick(["#ffbe22", "#60bc6d", "#fd86ae"]) }),
      parts: [
        { title: "Cap", body: <>
          {models("cap")}
          <Slider label="Cap height" value={s.height} min={8} max={28} unit="mm" def={19} onChange={height => update({ height })} />
          <Slider label="Spots" value={s.spots} min={0} max={20} def={12} onChange={n => update({ spots: Math.round(n) })} />
          {s.spots > 0 && <Slider label="Spot size" value={s.spotSize} min={2} max={9} step={.5} unit="mm" def={7.5} onChange={spotSize => update({ spotSize })} />}
        </> },
        { title: "Stem", body: models("stem") },
        face(),
        { title: "Accessory", body: models("accessory") },
        text("Name or initials"),
        { title: "Use it as", body: <>
          {models("use")}
          {!d.charm.on && s.magnet && <p className="text-xs text-ink-2">The rear tab has an underside pocket for an 8 × 2 mm magnet. The pocket measures 8.3 mm across and 2.1 mm deep.</p>}
        </> },
      ],
    };
    default: return { parts: [] };
  }
}
