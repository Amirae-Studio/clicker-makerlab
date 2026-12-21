"use client";
import { Shuffle } from "lucide-react";
import { BILLS, FRUITS, GILLS, HATS, TOPPER_COLORS, TOPPERS, ACCESSORIES, BREEDS, CAPS, EXPRESSIONS, FLAVOURS, STEMS, type SculptOptions, type Starter } from "@/lib/starters";
import type { Design } from "@/lib/types";
import type { SetD } from "./panels";
import { Btn, Label, Slider, Toggle, cx } from "./ui";

type Palette = Partial<Record<keyof Design["colors"], string>>;
export const starterColours: Partial<Record<Starter, Palette>> = {
  capybara: { shell: "Fur", lid: "Topper", trim: "Muzzle and ears", detail: "Face", cream: "Highlights", accent: "Cheeks", extra: "Topper details" },
  turtle: { shell: "Turtle", lid: "Fruit", trim: "Rind and scales", extra: "Seeds and segments", detail: "Face", cream: "Highlights", accent: "Cheeks" },
  frog: { shell: "Lily pad", lid: "Frog", cream: "Eyes", detail: "Expression", accent: "Flower and blush", trim: "Crown and pollen", extra: "Jewel" },
  duck: { shell: "Bathtub", lid: "Duckling", trim: "Bill", extra: "Water", cream: "Foam and rim", detail: "Eyes", accent: "Cheeks" },
  axolotl: { shell: "Body", lid: "Head", trim: "Gills and freckles", accent: "Fronds and cheeks", detail: "Face", cream: "Highlights", extra: "Name" },
  ghost: { shell: "Base", lid: "Ghost", trim: "Hat and stem", cream: "Pumpkin and ribbon", detail: "Face", accent: "Cheeks", extra: "Buckle and stars" },
  paw: { shell: "Fur", lid: "Main pad", accent: "Toe beans", cream: "Claws" },
  macaron: { shell: "Lower biscuit", lid: "Upper biscuit", cream: "Filling", trim: "Sprinkles", detail: "Face", accent: "Cheeks" },
  egg: { shell: "Egg white", lid: "Yolk", trim: "Pan", detail: "Face", accent: "Cheeks" },
  panic: { shell: "Housing", lid: "Button", cream: "Lettering and screws", accent: "Warning ring", detail: "Stripes and gasket" },
  cat: { shell: "Box", lid: "Fur", trim: "Markings", detail: "Face", accent: "Cheeks and ears", cream: "Lettering and tape" },
  mushroom: { shell: "Stem", lid: "Cap", cream: "Spots", detail: "Face and name", accent: "Cheeks", trim: "Accessory" },
};

function Choices<T extends string>({ label, items, value, change, swatch }: {
  label: string; items: readonly T[]; value?: string; change: (v: T) => void; swatch?: (v: T) => string;
}) {
  return <div role="group" aria-label={label}>
    <Label>{label}</Label>
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      {items.map(v => <button key={v} type="button" onClick={() => change(v)} aria-pressed={v === value}
        className={cx("inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition",
          value === v ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-2 hover:border-accent")}>
        {swatch && <span className="size-3.5 rounded-full border border-black/10" style={{ background: swatch(v) }} />}{v}
      </button>)}
    </div>
  </div>;
}

const pick = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];
const colours = ["#ed4456", "#bb8ef7", "#ff933e", "#24b1a0", "#ee7aa7", "#6091e6"];
const breeds = Object.keys(BREEDS) as (keyof typeof BREEDS)[];
const tubs = { Sky: "#9dc5ff", Mint: "#82d4bd", Rose: "#f6a3c1", Lemon: "#f6cd65", Lilac: "#b7a2ef" };
const flavours = Object.keys(FLAVOURS) as (keyof typeof FLAVOURS)[];

export function StarterControls({ d, set }: { d: Design; set: SetD }) {
  const id = d.starter, s = d.sculpt, c = d.colors;
  const update = (options: Partial<SculptOptions>, colors?: Partial<Design["colors"]>) => set(prev => ({
    ...prev, sculpt: { ...prev.sculpt, ...options }, colors: { ...prev.colors, ...colors },
  }));
  const expression = <Choices label="Expression" items={EXPRESSIONS} value={s.face} change={face => update({ face })} />;
  const text = (title: string) => <label className="block text-xs font-semibold text-ink-2">
    {title}
    <input type="text" maxLength={8} value={s.label} placeholder="A–Z, 0–9, ! ? -"
      aria-label={title} onChange={e => update({ label: e.target.value.toUpperCase().replace(/[^A-Z0-9 !?-]/g, "") })}
      className="mt-1.5 w-full rounded-xl border border-line bg-sunk px-3 py-2 text-sm font-bold tracking-wide text-ink focus:border-accent focus:outline-none" />
  </label>;
  switch (id) {
    case "capybara": return <>
      <Choices label="Pressable topper" items={TOPPERS} value={s.topper} swatch={v => TOPPER_COLORS[v][0]}
        change={topper => {
          const [lid, extra] = TOPPER_COLORS[topper];
          update({ topper }, { lid, extra });
        }} />
      {expression}
    </>;
    case "turtle": return <>
      <Choices label="Fruit shell" items={Object.keys(FRUITS) as (keyof typeof FRUITS)[]} value={s.fruit}
        swatch={v => FRUITS[v][0]} change={fruit => {
          const [lid, trim, extra] = FRUITS[fruit];
          update({ fruit }, { lid, trim, extra });
        }} />
      <Toggle label="Shell pattern" checked={s.pattern} onChange={pattern => update({ pattern })} />
      {expression}
    </>;
    case "frog": return <>
      {expression}
      <Toggle label="Crown" checked={s.crown} onChange={crown => update({ crown })} />
      <Toggle label="Lily flower" checked={s.lotus} onChange={lotus => update({ lotus })} />
      <Toggle label="Rosy cheeks" checked={s.cheeks} onChange={cheeks => update({ cheeks })} />
      <Toggle label="Tongue" checked={s.tongue} onChange={tongue => update({ tongue })} />
    </>;
    case "duck": return <>
      <Choices label="Bathtub" items={["Sky", "Mint", "Rose", "Lemon", "Lilac"] as const}
        swatch={v => tubs[v]} value={Object.keys(tubs).find(v => tubs[v as keyof typeof tubs] === c.shell)}
        change={v => update({}, { shell: tubs[v], charm: tubs[v] })} />
      <Choices label="Hat" items={["None","Bucket","Sailor"] as const} value={s.hat} change={hat => update({ hat })} />
      <Choices label="Bill" items={BILLS} value={s.bill} change={bill => update({ bill })} />
      <Slider label="Bubbles" min={0} max={16} value={s.bubbles} def={9} onChange={bubbles => update({ bubbles })} />
      <Slider label="Water level" min={1} max={4} step={.25} unit="mm" def={2} value={s.water} onChange={water => update({ water })} />
    </>;
    case "axolotl": return <>
      <Choices label="Gill shape" items={GILLS} value={s.gills} change={gills => update({ gills })} />
      <Toggle label="Freckles" checked={s.freckles} onChange={freckles => update({ freckles })} />
      {expression}
      {text("Name on the front")}
    </>;
    case "ghost": return <>
      {expression}
      <Choices label="Hat" items={HATS} value={s.hat} change={hat => update({ hat })} />
      <Toggle label="Little pumpkin" checked={s.pumpkin} onChange={pumpkin => update({ pumpkin })} />
      <Toggle label="Glow filament preview" checked={s.glow} onChange={glow => update({ glow })} />
      {s.glow && <p className="text-xs text-muted">Use glow-in-the-dark filament for the ghost body when printing.</p>}
    </>;
    case "paw": return <>
      <Choices label="Animal" items={["Cat", "Dog", "Bear"] as const} value={s.animal} change={animal => update({ animal })} />
      <Choices label="Pad shape" items={["Bean", "Round", "Heart"] as const} value={s.pad} change={pad => update({ pad })} />
      <Toggle label="Claws" checked={s.claws} onChange={claws => update({ claws })} />
    </>;
    case "macaron": return <>
      <Choices label="Flavour" items={flavours} swatch={v => FLAVOURS[v][0]}
        value={flavours.find(v => FLAVOURS[v][0] === c.lid && c.shell === c.lid && c.cream === FLAVOURS[v][1])}
        change={v => {
          const [lid, cream] = FLAVOURS[v];
          update({}, { lid, cream, shell: lid, charm: lid });
        }} />
      <Slider label="Filling thickness" unit="mm" value={s.filling} min={2.5} max={9} step={.5} def={5} onChange={filling => update({ filling })} />
      <Slider label="Sprinkles" value={s.sprinkles} min={0} max={24} def={12} onChange={n => update({ sprinkles: Math.round(n) })} />
      {expression}
    </>;
    case "egg": return <>
      <Slider label="Yolk size" unit="%" value={s.yolk} min={65} max={100} def={90} onChange={yolk => update({ yolk })} />
      <Choices label="Egg white" items={["Wavy", "Flower", "Round"] as const} value={s.white} change={white => update({ white })} />
      <Toggle label="Frying pan" checked={s.pan} onChange={pan => update({ pan })} />
      {expression}
    </>;
    case "panic": return <>
      {text("Button text")}
      <Choices label="Housing" items={["Square", "Round", "Hex"] as const} value={s.housing} change={housing => update({ housing })} />
      <Toggle label="Hazard stripes" checked={s.stripes} onChange={stripes => update({ stripes })} />
    </>;
    case "cat": return <>
      <Choices label="Breed & coat presets" items={breeds} swatch={v => BREEDS[v][0]}
        value={breeds.find(v => BREEDS[v][0] === c.lid && BREEDS[v][1] === c.trim)}
        change={v => {
          const [lid, trim, fur, ears] = BREEDS[v];
          update({ fur, ears }, { lid, trim });
        }} />
      <Choices label="Fur pattern" items={["Solid", "Tabby", "Bicolour", "Patches"] as const} value={s.fur} change={fur => update({ fur })} />
      <Choices label="Ears" items={["Pointy", "Round", "Folded"] as const} value={s.ears} change={ears => update({ ears })} />
      {expression}
      {text("Box text")}
    </>;
    case "mushroom": return <>
      <Btn className="w-full" onClick={() => update({
        cap: pick(CAPS), stem: pick(STEMS), accessory: pick(ACCESSORIES), face: pick(EXPRESSIONS),
        spots: Math.floor(Math.random() * 21), spotSize: pick([3, 4, 5, 6, 7]), height: pick([12, 15, 18, 21, 24]),
      }, { lid: pick(colours.filter(v => v !== c.lid)), trim: pick(["#ffbe22", "#60bc6d", "#fd86ae"]) })}>
        <Shuffle className="size-4" /> Generate variation
      </Btn>
      <Choices label="Cap style" items={CAPS} value={s.cap} change={cap => update({ cap })} />
      <Slider label="Cap height" value={s.height} min={8} max={28} unit="mm" def={19} onChange={height => update({ height })} />
      <Slider label="Spot count" value={s.spots} min={0} max={20} def={12} onChange={n => update({ spots: Math.round(n) })} />
      {s.spots > 0 && <Slider label="Spot size" value={s.spotSize} min={2} max={9} step={.5} unit="mm" def={7.5} onChange={spotSize => update({ spotSize })} />}
      <Choices label="Stem" items={STEMS} value={s.stem} change={stem => update({ stem })} />
      {expression}
      <Choices label="Accessory" items={ACCESSORIES} value={s.accessory} change={accessory => update({ accessory })} />
      {text("Name or initials")}
      <Choices label="Attachment" items={["Desk toy", "Keychain", "Magnet"] as const} value={d.charm.on ? "Keychain" : s.magnet ? "Magnet" : "Desk toy"}
        change={v => set(prev => ({ ...prev, charm: { ...prev.charm, on: v === "Keychain" }, sculpt: { ...prev.sculpt, magnet: v === "Magnet" } }))} />
      {s.magnet && !d.charm.on && <p className="text-xs text-ink-2">The rear tab has an underside pocket for an 8 × 2 mm magnet. The pocket measures 8.3 mm across and 2.1 mm deep.</p>}
    </>;
    default: return null;
  }
}
