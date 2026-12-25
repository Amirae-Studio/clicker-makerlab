"use client";
import { useMemo } from "react";
import { Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { pickerPalette } from "@/lib/colors";
import { clampTd, COMMON, guessTd, LAYERS, shadeCard, type FilamentPrefs, type Recipe, type Spool } from "@/lib/filaments";
import { uid } from "@/lib/types";
import { ColorPick, cx, Label, Note, PaletteContext, Section, Segmented, Tip, Toggle } from "./ui";

/** A spool's own colour is picked from everything, not from the spools already there. */
const ANY = pickerPalette([], null);

const TD_HELP = "How far light gets through the plastic, in mm. High means see-through (yellow, white), low means solid (black). HueForge users will know it. The starting value is an estimate: type the one from the maker or your own test print for truer shades.";

export default function FilamentsPanel({ prefs, set, recipes, sculpted, building }: {
  prefs: FilamentPrefs; set: (f: (p: FilamentPrefs) => FilamentPrefs) => void;
  recipes: Recipe[]; /** a 3D starter, which has no flat top to shade */ sculpted: boolean; building: boolean;
}) {
  const { spools } = prefs;
  const loaded = useMemo(() => spools.filter((s) => s.on), [spools]);
  const add = (s: Omit<Spool, "id" | "on">) => set((p) => ({ ...p, spools: [...p.spools, { ...s, id: uid(), on: true }] }));
  const edit = (id: string, ch: Partial<Spool>) => set((p) => ({ ...p, spools: p.spools.map((s) => (s.id === id ? { ...s, ...ch } : s)) }));
  const recolour = (s: Spool, hex: string) => edit(s.id, { hex: hex.toLowerCase(), ...(s.td === guessTd(s.hex) && { td: guessTd(hex) }) });
  const missing = COMMON.filter((c) => !spools.some((s) => s.hex === c.hex));
  const card = useMemo(() => prefs.shades && loaded.length > 1 ? shadeCard({ shades: true, layer: prefs.layer, spools: loaded }) : [], [prefs.shades, prefs.layer, loaded]);
  const name = (id: string | null) => { const s = spools.find((x) => x.id === id); return s ? s.name || s.hex.toUpperCase() : "?"; };
  const poor = recipes.filter((r) => r.off > 0.12);

  return (
    <>
      <Section title="Print with what you have">
        <Toggle label="Use only my filaments" checked={prefs.on} onChange={(on) => set((p) => ({ ...p, on }))}
          tip="Every colour changes to the closest one your filaments can print. The design keeps its own colours, so turning this off brings them back." />
        {prefs.on && !loaded.length && <Note tone="warn">{spools.length ? "All your filaments are switched off. Turn one on below." : "Add your filaments below to start."}</Note>}
      </Section>

      <Section title={spools.length ? `My filaments (${spools.length})` : "My filaments"}
        action={spools.length > 0 && <span className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">TD <Tip title="Transmission distance">{TD_HELP}</Tip></span>}>
        {spools.length > 0 && (
          <PaletteContext value={ANY}>
            <ul className="space-y-1.5">
              {spools.map((s) => (
                <li key={s.id} className="flex items-center gap-1.5 rounded-xl border border-line p-1.5">
                  <div className={cx("w-9 shrink-0", !s.on && "opacity-40")}><ColorPick compact value={s.hex} onChange={(hex) => recolour(s, hex)} /></div>
                  <input value={s.name} onChange={(e) => edit(s.id, { name: e.target.value.slice(0, 40) })} aria-label="Filament name" placeholder={s.hex.toUpperCase()} spellCheck={false}
                    className={cx("min-w-0 flex-1 rounded-lg bg-transparent px-1.5 py-1 text-[13px] font-semibold outline-none hover:bg-sunk focus:bg-sunk", s.on ? "text-ink" : "text-muted line-through")} />
                  <input key={s.td} defaultValue={s.td} aria-label={`Transmission distance of ${s.name || s.hex} in mm`} inputMode="decimal"
                    onBlur={(e) => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) edit(s.id, { td: clampTd(v) }); else e.target.value = String(s.td); }}
                    onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                    className="w-11 rounded-lg bg-sunk px-1.5 py-1 text-right font-mono text-xs text-ink outline-none focus:ring-2 focus:ring-accent/40" />
                  <button type="button" onClick={() => edit(s.id, { on: !s.on })} aria-pressed={s.on} title={s.on ? "Leave this filament out" : "Use this filament again"} aria-label={`Use ${s.name || s.hex}`}
                    className="rounded-lg p-1.5 text-muted hover:bg-sunk hover:text-ink">{s.on ? <Eye className="size-4" /> : <EyeOff className="size-4" />}</button>
                  <button type="button" onClick={() => set((p) => ({ ...p, spools: p.spools.filter((x) => x.id !== s.id) }))} title="Delete" aria-label={`Delete ${s.name || s.hex}`}
                    className="rounded-lg p-1.5 text-muted hover:bg-sunk hover:text-red-500"><Trash2 className="size-4" /></button>
                </li>
              ))}
            </ul>
          </PaletteContext>
        )}
        <div className="flex flex-wrap gap-1.5">
          {missing.map((c) => (
            <button key={c.name} type="button" onClick={() => add(c)} title={`Add ${c.name}`}
              className="flex items-center gap-1.5 rounded-full border border-line py-1 pl-1 pr-2.5 text-xs font-semibold text-ink-2 transition hover:border-line-2 hover:text-ink">
              <span className="size-4 rounded-full border border-black/10 dark:border-white/20" style={{ background: c.hex }} />{c.name}
            </button>
          ))}
          <button type="button" onClick={() => add({ name: "", hex: "#cccccc", td: guessTd("#cccccc") })}
            className="flex items-center gap-1 rounded-full bg-sunk px-2.5 py-1 text-xs font-semibold text-ink-2 hover:bg-line"><Plus className="size-3.5" />Other</button>
        </div>
      </Section>

      <Section title="Shades">
        <Toggle label="Mix shades by layering" checked={prefs.shades} onChange={(shades) => set((p) => ({ ...p, shades }))}
          tip="Prints a thin layer of one filament over another, so the lower one shines through: yellow over black gives a dark yellow, over white a light one. Works on the flat colours of the button top. The shell uses whole filaments." />
        {prefs.shades && (
          <>
            <div className="space-y-1.5">
              <Label tip="The model is made for this layer height, so slice it with the same one. The 3MF already carries it. Thinner layers give more shades and a longer print.">Layer height (mm)</Label>
              <Segmented size="sm" value={String(prefs.layer)} options={LAYERS.map((l) => ({ id: String(l), label: l.toFixed(2) }))} onChange={(l) => set((p) => ({ ...p, layer: Number(l) }))} />
            </div>
            {sculpted && <Note>3D starters have no flat top, so they use whole filaments. Shades work on picture clickers.</Note>}
            {!sculpted && card.length > 0 && (
              <div>
                <div className="mb-1.5 text-xs font-semibold text-ink-2">Extra shades you can print</div>
                <div className="grid grid-cols-10 gap-1">{card.map((c) => <span key={c} title={c} className="aspect-square rounded-md border border-black/10 dark:border-white/15" style={{ background: c }} />)}</div>
              </div>
            )}
            {!sculpted && loaded.length === 1 && <p className="text-xs text-muted">Add a second filament to mix shades.</p>}
          </>
        )}
      </Section>

      {recipes.length > 0 && (
        <Section title="How this clicker prints">
          {poor.length > 0 && <Note tone="warn">{poor.length === 1 ? "One colour is" : `${poor.length} colours are`} far from the design. A filament closer to {poor.length === 1 ? "it" : "them"} would help.</Note>}
          <ul className={cx("space-y-1.5 transition-opacity", building && "opacity-50")}>
            {recipes.map((r) => (
              <li key={[r.want, r.look, r.top, r.under, r.t].join()} className="flex items-center gap-2.5 text-xs">
                <span className="flex shrink-0 overflow-hidden rounded-lg border border-black/10 dark:border-white/15" title={`Design ${r.want} · prints as ${r.look}`}>
                  <span className="h-7 w-5" style={{ background: r.want }} /><span className="h-7 w-7" style={{ background: r.look }} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">{r.under ? <>{name(r.top)} over {name(r.under)}</> : name(r.top)}</span>
                  <span className="block truncate text-muted" title={r.parts.join(", ")}>{r.under && `${r.layers} ${r.layers === 1 ? "layer" : "layers"}, ${r.t.toFixed(2)} mm · `}{r.parts.join(", ")}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted">Left: the design. Right: how it should look printed. Real shades depend on your filament, so try a small print first.</p>
        </Section>
      )}
    </>
  );
}
