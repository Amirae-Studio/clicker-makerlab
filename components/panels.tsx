"use client";
import { useContext, useMemo, useRef, useState } from "react";
import { Plus, Trash2, Copy, Wand2, Lock, Shuffle, Upload, LayoutGrid, ImageIcon, Type as TypeIcon, Sparkles, Check, PanelTop, PanelBottom, Square } from "lucide-react";
import { switches, type SwitchName } from "@/lib/clickSound";
import { MX_STROKE, type SwitchView } from "@/lib/cherryMx";
import { isIceCream, STARTERS } from "@/lib/starters";
import { ALL_SHAPES, MAIN_SHAPES, shapeIconD, type ShapeId } from "@/lib/shapes";
import { TEXTURES, texture, type Texture } from "@/lib/shell";
import { isWallPattern, WALL_PATTERNS, type WallPattern } from "@/lib/wallPatterns";
import { toSvgD } from "@/lib/geom";
import { ALL_FONTS } from "@/lib/fonts";
import type { Design, TextItem, ReliefStyle, Artwork } from "@/lib/types";
import { edgePicture, MAX_COVER_ROWS, uid, DEFAULT_DESIGN as D0, FIT_PRESETS, starterFit } from "@/lib/types";
import { artTileSrc, wordTileSrc } from "@/lib/tiles";
import type { Model } from "@/lib/build";
import { Section, Slider, Toggle, Segmented, Tile, ColorPick, PaletteContext, PictureChoice, Btn, Fold, Note, Label, cx } from "./ui";
import { starterColours, starterOptions } from "./StarterControls";
import FontPicker from "./FontPicker";
import { blends, inkOn, shadeOf, type Mark } from "@/lib/underside";
import { ProBadge } from "./Pro";
import { isProFeature, isProTexture } from "@/lib/pro";

export type SetD = (f: (d: Design) => Design) => void;
export interface PanelProps { d: Design; set: SetD; model: Model | null; art: Artwork | null }

function useUpd<K extends keyof Design>(set: SetD, k: K) {
  return (patch: Partial<Design[K]>) => set((d) => ({ ...d, [k]: { ...(d[k] as object), ...patch } }));
}

/** The clicker's size. It is in the Custom, Starters and Shell panels, because people look for it in either. */
export function SizeSlider({ d, set, model }: Pick<PanelProps, "d" | "set" | "model">) {
  const up = useUpd(set, "shape");
  const s = d.shape;
  // A traced picture's outline follows the picture, so there is no size to keep. The view says when it grew.
  const canKeep = !d.starter && s.id !== "traced";
  return (
    <>
      <Slider label="Size" unit="mm" min={28} max={90} step={0.5} def={d.starter ? STARTERS[d.starter].size : D0.shape.size} value={s.size} onChange={(size) => up({ size })}
        tip={!d.starter && s.id === "traced"
          ? "How big the whole picture is, including any background that was removed. The finished size is shown under the view. If it is too small for the switch, the clicker grows until the switch fits."
          : "The longest side. If it is too small for the switch, the clicker grows until the switch fits."} />
      {canKeep && model && model.grown > 1.001 && (
        <div className="flex items-center gap-2 rounded-xl border border-mint/30 bg-mint/10 px-3 py-2 text-xs text-ink-2">
          <Sparkles className="size-4 shrink-0 text-mint" />
          <span className="flex-1">Made a little bigger so the switch fits.</span>
          <button type="button" className="font-semibold text-mint hover:underline" onClick={() => up({ size: Math.ceil(s.size * model.grown) })}>Keep</button>
        </div>
      )}
    </>
  );
}

function starterPalette(d: Design): Partial<Record<keyof Design["colors"], string>> {
  const id = d.starter!;
  const details: Partial<Record<keyof Design["colors"], string>> =
    id === "tree" ? { detail: "Star and gold baubles", accent: "Ribbon and red baubles", cream: "Snow and candy cane" }
    : id === "bunny" ? { detail: "Face", accent: "Cheeks and inner ears" }
    : { detail: "Face", accent: "Cheeks", cream: "Eye highlights" };
  return starterColours[id] ?? { shell: "Shell", lid: "Top", ...details };
}

/** A 3D clicker's settings: size and ready-made looks first, then every part. Only the full colour list is folded. */
function StarterEditor({ d, set, model }: Pick<PanelProps, "d" | "set" | "model">) {
  const { looks, surprise, parts } = starterOptions(d, set);
  const colors = useUpd(set, "colors");
  const palette = Object.entries({ ...starterPalette(d), ...(d.charm.on && { charm: "Keychain loop" }) }) as [keyof Design["colors"], string][];
  const shuffle = surprise && <Btn onClick={surprise}><Shuffle className="size-3.5" />Surprise me</Btn>;
  return (
    <>
      <div className="space-y-3 border-b border-line p-4">
        <SizeSlider d={d} set={set} model={model} />
        {!looks && shuffle}
      </div>
      {looks && <Section title={looks.title} action={shuffle}>{looks.body}</Section>}
      {parts.map((p) => <Section key={p.title} title={p.title}>{p.body}</Section>)}
      <Fold title={parts.length ? "All colours" : "Colours"} startOpen={!parts.length} now={
        <span className="inline-flex -space-x-1 align-middle">
          {[...new Set(palette.map(([key]) => d.colors[key]))].slice(0, 7).map((c) => <span key={c} className="size-4 rounded-full border-2 border-panel" style={{ background: c }} />)}
        </span>
      }>
        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          {palette.map(([key, label]) => (
            <div key={key} className="flex min-w-0 items-center gap-2">
              <div className="w-[38px] shrink-0"><ColorPick compact label={label} value={d.colors[key]} onChange={(v) => colors({ [key]: v })} /></div>
              <span className="text-xs font-semibold leading-tight text-ink-2">{label}</span>
            </div>
          ))}
        </div>
      </Fold>
    </>
  );
}

export function StarterPanel({ d, set, model }: Pick<PanelProps, "d" | "set" | "model">) {
  return d.starter ? <StarterEditor key={d.starter} d={d} set={set} model={model} /> : null;
}

/* ---------------- Outline shape ---------------- */
function ShapeIcon({ id, d }: { id: ShapeId; d: Design }) {
  const path = useMemo(() => shapeIconD(id, d.shape), [id, d.shape]);
  if (id === "traced") return (
    <svg viewBox="-1.2 -1.2 2.4 2.4" className="size-11"><path d="M-0.8 0.2 C-1 -0.6 -0.2 -1 0.2 -0.7 C0.7 -1.05 1.1 -0.4 0.8 0.1 C1.05 0.7 0.3 1 -0.1 0.8 C-0.6 1.05 -1.1 0.7 -0.8 0.2Z" fill="currentColor" className="text-ink-2/70" strokeDasharray="0.15 0.1" stroke="var(--accent)" strokeWidth="0.06" /></svg>
  );
  return <svg viewBox="-1.2 -1.2 2.4 2.4" className="size-11"><path d={path} fill="currentColor" className="text-ink-2/70" fillRule="evenodd" /></svg>;
}

export function ShapePanel({ d, set, art, model }: PanelProps) {
  const up = useUpd(set, "shape");
  const [more, setMore] = useState(false);
  if (d.starter) return <StarterPanel d={d} set={set} model={model} />;
  const s = d.shape, id = s.id;
  const list = more ? ALL_SHAPES.map((x) => x.id) : MAIN_SHAPES;
  return (
    <>
      <Section title="Outline">
        <div className="grid grid-cols-4 gap-2">
          {list.map((sid) => (
            <Tile key={sid} active={id === sid} onClick={() => up({ id: sid })} label={ALL_SHAPES.find((x) => x.id === sid)!.label}>
              <ShapeIcon id={sid} d={d} />
            </Tile>
          ))}
        </div>
        <Btn variant="outline" className="w-full" onClick={() => setMore(!more)}>{more ? "Fewer shapes" : `Show all ${ALL_SHAPES.length} shapes`}</Btn>
        {id === "traced" && !art && <Note>Add a picture and the outline will follow it.</Note>}
      </Section>
      <Fold title="Adjust the outline">
        {id === "traced"
          ? <Slider label="Smoothness" min={0} max={6} step={1} def={D0.shape.smooth} value={s.smooth} onChange={(v) => up({ smooth: v })} tip="Higher values round off small corners and notches around the picture." />
          : <>
            {id === "gem" && <Slider label="Sides" min={3} max={12} value={s.sides} onChange={(v) => up({ sides: v })} />}
            {(id === "star" || id === "flower" || id === "badge") && <Slider label="Points" min={3} max={12} value={s.points} onChange={(v) => up({ points: v })} />}
            {id === "star" && <Slider label="Pinch" min={0.3} max={0.85} step={0.01} value={s.pinch} onChange={(v) => up({ pinch: v })} />}
            {["star", "gem", "shield", "arch", "squircle"].includes(id) && <Slider label="Round corners" min={0} max={1} step={0.01} value={s.round} onChange={(v) => up({ round: v })} />}
            {id === "blob" && <Btn variant="soft" onClick={() => up({ seed: Math.random() * 10 })}><Shuffle className="size-4" /> New blob</Btn>}
            <Slider label="Stretch" min={0.6} max={1.6} step={0.01} value={s.stretch} onChange={(v) => up({ stretch: v })} format={(v) => `${v.toFixed(2)}×`} />
          </>}
        <Toggle label="Keep this outline" icon={<Lock className="size-3.5 text-muted" />} checked={s.lock} onChange={(v) => up({ lock: v })} tip="Keeps the current outline even if you change the picture." />
      </Fold>
    </>
  );
}

/** The two kinds of picture clicker, and whether the picture sits on a plate. Then how far its colours stand up. */
export function PictureStylePanel({ d, set, art, model, building }: PanelProps & { building: boolean }) {
  const upR = useUpd(set, "relief");
  const r = d.relief;
  if (!art) return null;
  const traced = d.shape.id === "traced";
  const fitted = edgePicture(d) && d.mech.kind === "stem";
  // Without a colour that covers enough of the picture there is nothing to make the top from.
  const noBase = r.base && !building && !!model && !model.regions.some((x) => x.base);
  return (
    <>
      {traced && <>
        <Section title="Clicker type">
          <PictureChoice label="Clicker type" value={fitted ? "fitted" : "raised"}
            onChange={(type) => set((dd) => ({
              ...dd,
              fit: { ...dd.fit, guide: type === "raised", mxClearance: type === "fitted" || dd.fit.mxClearance },
              mech: type === "fitted" ? { ...dd.mech, kind: "stem" } : dd.mech,
            }))}
            options={[
              { id: "fitted", image: "type-fitted", title: "Fitted", hint: "The shell hugs the picture. Sits low." },
              { id: "raised", image: "type-raised", title: "Raised", hint: "The button stands tall above the shell." },
            ]} />
        </Section>
        <Section title="Button top">
          <PictureChoice label="Button top" value={r.base ? "picture" : "plate"} onChange={(v) => upR({ base: v === "picture" })}
            options={[
              { id: "picture", image: "top-picture", title: "Picture only", hint: "Its main colour is the button." },
              { id: "plate", image: "top-plate", title: "On a plate", hint: "The picture sits on a plain button." },
            ]} />
          {noBase && <Note>No single colour covers enough of this picture, so it stays on a plate.</Note>}
          {(!r.base || noBase) && <ColorPick label="Plate" value={d.colors.lid} onChange={(lid) => set((dd) => ({ ...dd, colors: { ...dd.colors, lid } }))} />}
        </Section>
      </>}
      <DepthSection d={d} set={set} />
    </>
  );
}

/** Where the picture sits on a ready-made outline, and the settings few people need. */
export function PictureDetailsPanel({ d, set, art }: Pick<PanelProps, "d" | "set" | "art">) {
  const up = useUpd(set, "shape");
  const upR = useUpd(set, "relief");
  const s = d.shape, r = d.relief;
  const traced = !!art && s.id === "traced";
  const fitted = traced && edgePicture(d) && d.mech.kind === "stem";
  const turn = <Slider label="Turn picture" unit="°" min={-180} max={180} def={0} value={s.artRot} onChange={(v) => up({ artRot: v })} />;
  return (
    <>
      {art && !traced && (
        <Section title="Picture position">
          <Slider label="Picture size" min={0.2} max={1.6} step={0.01} def={1} value={s.artScale} onChange={(v) => up({ artScale: v })} format={(v) => `${Math.round(v * 100)}%`} />
          <Slider label="Left / right" unit="mm" min={-30} max={30} step={0.1} def={0} value={s.artX} onChange={(v) => up({ artX: v })} />
          <Slider label="Down / up" unit="mm" min={-30} max={30} step={0.1} def={0} value={s.artY} onChange={(v) => up({ artY: v })} />
          {turn}
        </Section>
      )}
      <Fold title="Button details">
        {traced && <Slider label="Border" unit="mm" min={0} max={8} step={0.1} def={D0.shape.border} value={s.border} onChange={(v) => up({ border: v })}
          tip="Space between the picture and the edge of the button. At 0 the picture runs right to the edge." />}
        {fitted
          ? <Slider key="fitted" label="Thickness" unit="mm" min={6.8} max={10} step={0.01} def={D0.relief.edgeLid} value={r.edgeLid} onChange={edgeLid => upR({ edgeLid })}
              tip="How thick the button is. It needs at least 6.8 mm to hold the switch stem." />
          : <Slider key="standard" label="Thickness" unit="mm" min={1.6} max={8} step={0.1} def={D0.relief.lid} value={r.lid} onChange={(v) => upR({ lid: v })} />}
        <Slider label="Rounded edge" unit="mm" min={0} max={2} step={0.05} def={D0.relief.bevel} value={r.bevel} onChange={(v) => upR({ bevel: v })} />
        {art && <Slider label="Trim picture" unit="mm" min={0} max={4} step={0.1} def={0} value={r.inset} onChange={(v) => upR({ inset: v })} tip="Cuts the picture back from the edge of the button." />}
        {art && r.style === "steps" && <Slider label="Stair step" unit="mm" min={0} max={1.2} step={0.05} def={D0.relief.step} value={r.step} onChange={(v) => upR({ step: v })} tip="How much higher each colour stands than the one before." />}
        {traced && turn}
        {fitted && <Toggle label="Printed support disc" checked={r.stemPad} onChange={stemPad => upR({ stemPad })}
          tip="Adds a small disc under the stem so it prints cleanly. Remove it before you fit the switch. Turn it off if you add your own supports." />}
      </Fold>
    </>
  );
}

/* ---------------- Lettering ---------------- */
const baseColor = (d: Design, model: Model | null) => model?.parts.find((p) => p.key === "shell")?.color ?? d.colors.shell;

interface UnderLook { inlay: boolean; color: string; mark: Mark; markColor: string; markSize: number }
/** Colour choices for lettering on the base, shared by the Underside and Text panels. */
function UnderStyle({ look, shell, onChange }: { look: UnderLook; shell: string; onChange: (p: Partial<UnderLook>) => void }) {
  const behind = look.mark === "none" ? shell : look.markColor;
  // Start from colours that can be read. Anyone can still pick others.
  const setInlay = (inlay: boolean) => onChange({ inlay, ...(inlay && blends(look.color, behind) && { color: inkOn(behind) }) });
  const setMark = (mark: Mark) => {
    const markColor = blends(look.markColor, shell) ? inkOn(shell) : look.markColor, under = mark === "none" ? shell : markColor;
    onChange({ mark, markColor, ...(look.inlay && blends(look.color, under) && { color: inkOn(under) }) });
  };
  return (
    <>
      <Label>Letters</Label>
      <Segmented value={look.inlay ? "ink" : "cut"} onChange={(v) => setInlay(v === "ink")} options={[{ id: "cut", label: "Cut in" }, { id: "ink", label: "Coloured" }]} />
      <Label>Highlight</Label>
      <Segmented size="sm" value={look.mark} onChange={setMark} options={[{ id: "none", label: "None" }, { id: "outline", label: "Outline" }, { id: "label", label: "Label" }, { id: "base", label: "Base" }]} />
      {(look.inlay || look.mark !== "none") && (
        <div className="grid grid-cols-2 gap-2">
          {look.inlay && <ColorPick label="Letters" value={look.color} onChange={(color) => onChange({ color })} />}
          {look.mark !== "none" && <ColorPick label="Highlight" value={look.markColor} onChange={(markColor) => onChange({ markColor })} />}
        </div>
      )}
      {(look.mark === "outline" || look.mark === "label") &&
        <Slider label="Highlight width" unit="mm" min={0.4} max={4} step={0.1} def={D0.under.markSize} value={look.markSize} onChange={(markSize) => onChange({ markSize })} />}
      {look.inlay && blends(look.color, behind) && <Note tone="warn">The letters are almost the same colour as what is behind them.</Note>}
      {(look.inlay || look.mark !== "none") && <p className="text-xs text-ink-2">Colours sit flush in the first layers, so the base stays flat. STL files have no colours, so there the letters are cut in.</p>}
    </>
  );
}

export function newText(d: Design, i: number): TextItem {
  return {
    id: uid(), text: i === 0 ? "Hello" : "Text", font: "Fredoka", color: "#ffffff", size: Math.round(d.shape.size * 0.14),
    x: 0, y: -d.shape.size * 0.25 + i * 4, rot: 0, height: 1.6, spacing: 0.2, halo: 0.8, haloColor: "#18171c", surface: d.starter ? "underside" : "lid", curve: 0,
  };
}

export function LetteringPanel({ d, set, model, selected, onSelect }: PanelProps & { selected: string | null; onSelect: (id: string | null) => void }) {
  const texts = d.texts;
  const cur = texts.find((t) => t.id === selected) ?? texts[texts.length - 1];
  const upT = (id: string, p: Partial<TextItem>) => set((dd) => ({ ...dd, texts: dd.texts.map((t) => (t.id === id ? { ...t, ...p } : t)) }));
  const add = () => { const t = newText(d, texts.length); set((dd) => ({ ...dd, texts: [...dd.texts, t] })); onSelect(t.id); };
  return (
    <>
      <Section title="Your text" action={<Btn variant="primary" onClick={add}><Plus className="size-4" />Add</Btn>}>
        {d.starter && <Note>Lettering goes on the flat underside of this clicker. {isProFeature("message") && <ProBadge />}</Note>}
        {texts.length === 0 && (
          <button type="button" onClick={add} className="w-full rounded-2xl border-2 border-dashed border-line-2 p-6 text-center text-sm text-muted hover:border-accent hover:text-ink">
            <span className="font-display text-2xl text-ink">Aa</span><br />Add your first words
          </button>
        )}
        <div className="flex flex-wrap gap-2">
          {texts.map((t) => (
            <button key={t.id} type="button" onClick={() => onSelect(t.id)}
              className={cx("max-w-full truncate rounded-xl border-2 px-3 py-1.5 text-sm", cur?.id === t.id ? "border-accent bg-accent-soft" : "border-line bg-panel")}
              style={{ fontFamily: `"${t.font}"` }}>{t.text || "…"}</button>
          ))}
        </div>
      </Section>
      {cur && (
        <Section title="Selected text" action={
          <div className="flex gap-1">
            <Btn variant="ghost" title="Duplicate" onClick={() => { const c = { ...cur, id: uid(), y: cur.y - cur.size * 1.6 }; set((dd) => ({ ...dd, texts: [...dd.texts, c] })); onSelect(c.id); }}><Copy className="size-4" /></Btn>
            <Btn variant="ghost" title="Delete" onClick={() => { set((dd) => ({ ...dd, texts: dd.texts.filter((t) => t.id !== cur.id) })); onSelect(null); }}><Trash2 className="size-4 text-red-500" /></Btn>
          </div>
        }>
          <textarea value={cur.text} onChange={(e) => upT(cur.id, { text: e.target.value })} rows={2}
            className="w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-base outline-none focus:ring-2 focus:ring-accent/40" style={{ fontFamily: `"${cur.font}"` }} />
          <FontPicker value={cur.font} onChange={(f) => upT(cur.id, { font: f })} />
          {!d.starter && <Segmented value={cur.surface} onChange={(v) => upT(cur.id, { surface: v })} options={[{ id: "lid", label: "On the button" }, { id: "underside", label: <>On the base{isProFeature("message") && <ProBadge />}</> }]} />}
          {cur.surface === "underside" ? (
            <UnderStyle shell={baseColor(d, model)} look={{ inlay: !!cur.inlay, color: cur.color, mark: cur.mark ?? "none", markColor: cur.haloColor, markSize: cur.halo }}
              onChange={({ markColor, markSize, ...p }) => upT(cur.id, { ...p, ...(markColor && { haloColor: markColor }), ...(markSize !== undefined && { halo: markSize }) })} />
          ) : <div className="grid grid-cols-2 gap-2">
            <ColorPick label="Letters" value={cur.color} onChange={(c) => upT(cur.id, { color: c })} />
            <ColorPick label="Outline" value={cur.haloColor} onChange={(c) => upT(cur.id, { haloColor: c })} />
          </div>}
          <Slider label="Size" unit="mm" min={2} max={30} step={0.1} value={cur.size} onChange={(v) => upT(cur.id, { size: v })} />
          <Slider label="Rotate" unit="°" min={-180} max={180} def={0} value={cur.rot} onChange={(v) => upT(cur.id, { rot: v })} />
          <Slider label="Bend" unit="°" min={-180} max={180} def={0} value={cur.curve} onChange={(v) => upT(cur.id, { curve: v })} />
          <Btn variant="soft" className="w-full" onClick={() => upT(cur.id, { font: ALL_FONTS[Math.floor(Math.random() * ALL_FONTS.length)] })}><Wand2 className="size-4" />Surprise me with a font</Btn>
        </Section>
      )}
      {cur && (
        <Fold title="Text details">
          {cur.surface === "lid" && <Slider label="Outline" unit="mm" min={0} max={3} step={0.1} value={cur.halo} onChange={(v) => upT(cur.id, { halo: v })} />}
          {cur.surface === "lid" && <Slider label="Height" unit="mm" min={0.4} max={4} step={0.1} value={cur.height} onChange={(v) => upT(cur.id, { height: v })} />}
          <Slider label="Letter spacing" unit="mm" min={-1} max={4} step={0.05} value={cur.spacing} onChange={(v) => upT(cur.id, { spacing: v })} />
          <Slider label="Left / right" unit="mm" min={-50} max={50} step={0.1} value={cur.x} onChange={(v) => upT(cur.id, { x: v })} />
          <Slider label="Down / up" unit="mm" min={-50} max={50} step={0.1} value={cur.y} onChange={(v) => upT(cur.id, { y: v })} />
        </Fold>
      )}
    </>
  );
}

/* ---------------- Shell ---------------- */
/** The repeat a pattern looks best at until someone picks their own. */
const naturalPeriod = (id: Texture) => (isWallPattern(id) ? WALL_PATTERNS[id].size : D0.shell.period);

/** A lit swatch of the wall. Runs of equal shade merge, which keeps the SVG light. */
function PatternPreview({ id }: { id: WallPattern }) {
  const shades = useMemo(() => {
    const W = 96, H = 48, levels = 12, { height, up } = WALL_PATTERNS[id];
    // Icing covers the wall once; the others repeat over about two and a half tiles. Stalks are narrow, so show more.
    const across = id === "drip" || id === "bamboo" ? 4.6 : 2.6, rows = id === "drip" ? 2 : (across * H) / W / up;
    const at = (x: number, y: number) => height((x / W) * across + 8, ((H - y) / H) * rows, { around: 32, rows });
    const paths: string[] = Array(levels).fill("");
    for (let y = 0; y < H; y++) {
      let from = 0, last = -1;
      for (let x = 0; x <= W; x++) {
        let k = -1;
        if (x < W) {
          const h = at(x + 0.5, y + 0.5), slope = h - at(x - 0.5, y - 0.5);
          // Lit from the lower left. Shallow facets need the light as much as steep edges do.
          const light = Math.max(-0.3, Math.min(0.3, slope * 8));
          k = Math.round(Math.max(0, Math.min(1, 0.2 + 0.5 * h + light)) * (levels - 1));
        }
        if (k === last) continue;
        if (last >= 0) paths[last] += `M${from} ${y}h${x - from}v1h${from - x}z`;
        from = x; last = k;
      }
    }
    return paths;
  }, [id]);
  return (
    <svg viewBox="0 0 96 48" className="h-9 w-full overflow-hidden rounded-md" preserveAspectRatio="xMidYMid slice" shapeRendering="crispEdges">
      {shades.map((p, k) => p && <path key={k} d={p} fill={`hsl(18 22% ${40 + (k / (shades.length - 1)) * 50}%)`} />)}
    </svg>
  );
}

export function TexturePreview({ id, src }: { id: Texture; src?: string }) {
  const cells = useMemo(() => {
    if (id === "custom" || isWallPattern(id)) return [];
    const out: { x: number; y: number; v: number }[] = [];
    for (let i = 0; i < 24; i++) for (let j = 0; j < 14; j++) out.push({ x: i, y: j, v: texture(id, i / 6, (13 - j) / 7, 0.5) });
    return out;
  }, [id]);
  if (isWallPattern(id)) return <PatternPreview id={id} />;
  if (id === "custom") return (
    <div className="grid h-9 w-full place-items-center overflow-hidden rounded-md bg-sunk" style={src ? { backgroundImage: `url(${src})`, backgroundSize: "auto 100%", backgroundRepeat: "repeat-x", filter: "grayscale(1) contrast(1.2)" } : undefined}>
      {!src && <Plus className="size-4 text-muted" />}
    </div>
  );
  return (
    <svg viewBox="0 0 24 14" className="h-9 w-full overflow-hidden rounded-md" preserveAspectRatio="none">
      {cells.map((c, k) => <rect key={k} x={c.x} y={c.y} width={1.05} height={1.05} fill={`hsl(18 22% ${(44 + c.v * 46).toFixed(1)}%)`} />)}
    </svg>
  );
}

/** The shell itself: size, colour, what is inside it, and its walls. */
export function ShellPanel({ d, set, model }: PanelProps) {
  const up = useUpd(set, "shell");
  const s = d.shell;
  const setColour = (shell: string) => set((dd) => ({ ...dd, colors: { ...dd.colors, shell } }));
  const top = d.starter ? undefined : model?.lidColor;
  return (
    <>
      <Section title="Size and colour">
        <SizeSlider d={d} set={set} model={model} />
        <ColorPick label={d.starter ? starterPalette(d).shell : "Shell"} value={d.colors.shell} onChange={setColour} />
        {top && top.toLowerCase() !== d.colors.shell.toLowerCase() && (
          <Btn className="w-full" onClick={() => setColour(top)}>
            <span className="size-3.5 rounded-full border border-black/15" style={{ background: top }} /> Match the button
          </Btn>
        )}
      </Section>
      {/* an ice cream cone is always solid around its switch */}
      {!isIceCream(d.starter) && (
        <Section title="Inside the shell">
          <PictureChoice label="Inside the shell" value={s.fill ? "filled" : "hollow"} onChange={(v) => up({ fill: v === "filled" })}
            options={[
              { id: "hollow", image: "shell-hollow", title: "Hollow", hint: "Lighter, uses less filament." },
              { id: "filled", image: "shell-filled", title: "Filled", hint: "Solid up to the switch. Heavier and sturdier." },
            ]} />
        </Section>
      )}
      <Section title="Build">
        <Slider label="Wall thickness" unit="mm" min={1.2} max={5} step={0.1} def={D0.shell.wall} value={s.wall} onChange={(v) => up({ wall: v })} tip="Thicker walls are stronger. Thinner walls leave more room for the switch." />
        <Slider label="Extra height" unit="mm" min={0} max={20} step={0.5} def={0} value={s.extra} onChange={(v) => up({ extra: v })} tip="Makes the whole clicker taller. The click feels the same." />
        <Slider label="Round top edge" unit="mm" min={0} max={2.5} step={0.1} def={D0.shell.soft} value={s.soft} onChange={(v) => up({ soft: v })}
          tip="Can't round more than about two thirds of the wall. Thicken the wall for a rounder rim." />
        <Slider label="Round bottom edge" unit="mm" min={0} max={6} step={0.1} def={D0.shell.softBottom} value={s.softBottom} onChange={(v) => up({ softBottom: v })}
          tip="A softer, pebble-like base. Big values leave a smaller flat foot to stand on." />
      </Section>
    </>
  );
}

/* ---------------- Wall pattern ---------------- */
export function PatternPanel({ d, set, art }: PanelProps) {
  const up = useUpd(set, "shell");
  const s = d.shell, cu = s.custom;
  const upC = (p: Partial<Design["shell"]["custom"]>) => set((dd) => ({ ...dd, shell: { ...dd.shell, custom: { ...dd.shell.custom, ...p } } }));
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const applyWord = async (word = cu.word, font = cu.font) => { setBusy(true); try { upC({ kind: "word", word, font, src: await wordTileSrc(word, font) }); } finally { setBusy(false); } };
  const pickCustom = () => { up({ texture: "custom", period: Math.max(s.period, 12), depth: Math.max(s.depth, 1) }); if (!cu.src) void applyWord(); };
  // Hearts need more room than ribs. Follow each pattern's own size until the slider is moved.
  const pick = (id: Texture) => up({
    texture: id,
    period: s.period === naturalPeriod(s.texture) ? naturalPeriod(id) : isWallPattern(id) ? Math.max(s.period, naturalPeriod(id)) : s.period,
  });
  return (
    <>
      <Section title="Where it goes">
        <Segmented size="sm" value={s.cover} onChange={(cover) => up({ cover })} options={[
          { id: "full", label: "Whole wall", icon: <Square className="size-3.5" /> },
          { id: "top", label: "Top", icon: <PanelTop className="size-3.5" /> },
          { id: "bottom", label: "Bottom", icon: <PanelBottom className="size-3.5" /> },
        ]} />
        {s.cover !== "full" && s.texture !== "smooth" && <Slider label="Lining height" min={1} max={MAX_COVER_ROWS} step={1} def={D0.shell.coverRows} value={s.coverRows} onChange={(v) => up({ coverRows: v })}
          format={(v) => (v === 1 ? "1 row" : `${v} rows`)} tip="How many rows of the pattern line the edge. Change the pattern's size below for a finer or bolder lining." />}
      </Section>
      <Section title="Pattern around the shell">
        <div className="grid grid-cols-3 gap-2">
          {TEXTURES.map((t) => (
            <Tile key={t.id} active={s.texture === t.id} onClick={() => (t.id === "custom" ? pickCustom() : pick(t.id))} label={t.label} className="relative">
              <TexturePreview id={t.id} src={cu.src} />
              {isProTexture(t.id) && <ProBadge className="absolute right-1 top-1" />}
            </Tile>
          ))}
        </div>
      </Section>
      {s.texture === "custom" && (
        <Section title="Your own pattern" hint="Dark parts stand out from the wall, light parts stay flat.">
          <Segmented value={cu.kind} onChange={(k) => {
            if (k === "word") void applyWord();
            if (k === "art" && art) upC({ kind: "art", src: artTileSrc(art) });
            if (k === "image") file.current?.click();
          }} options={[{ id: "word", label: "Word", icon: <TypeIcon className="size-3.5" /> }, { id: "image", label: "Upload", icon: <Upload className="size-3.5" /> }, { id: "art", label: "My art", icon: <ImageIcon className="size-3.5" /> }]} />
          <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = "";
            if (!f) return;
            const r = new FileReader(); r.onload = () => upC({ kind: "image", src: String(r.result) }); r.readAsDataURL(f);
          }} />
          {cu.kind === "word" && (
            <div className="space-y-2">
              <div className="flex gap-2">
                <input value={cu.word} onChange={(e) => upC({ word: e.target.value })} onBlur={() => applyWord()} onKeyDown={(e) => { if (e.key === "Enter") void applyWord(); }}
                  placeholder="♥ or a word" className="min-w-0 flex-1 rounded-xl border border-line bg-panel px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-accent/40" style={{ fontFamily: `"${cu.font}"` }} />
                <Btn variant="primary" onClick={() => applyWord()} disabled={busy}>Use</Btn>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {["♥", "★", "✿", "☁", "♪", "LOVE", "hi!", "☕"].map((w) => (
                  <button key={w} type="button" onClick={() => applyWord(w)} className="rounded-lg border border-line bg-panel px-2.5 py-1 text-sm hover:border-accent">{w}</button>
                ))}
              </div>
              <FontPicker value={cu.font} onChange={(f) => applyWord(cu.word, f)} />
            </div>
          )}
          {cu.kind === "art" && !art && <Note>Add a picture in the Custom tab first.</Note>}
          {cu.src && (
            <div className="flex items-center gap-3 rounded-xl border border-line p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={cu.src} alt="" className={cx("h-12 w-20 rounded-lg bg-white object-contain", cu.invert && "invert")} />
              <div className="flex-1"><Toggle label="Flip raised / flat" checked={cu.invert} onChange={(v) => upC({ invert: v })} /></div>
            </div>
          )}
        </Section>
      )}
      {s.texture === "custom" && cu.src && (
        <Section title="Placement">
          <Segmented value={cu.scatter ? "scatter" : "grid"} onChange={(k) => upC({ scatter: k === "scatter" })}
            options={[{ id: "grid", label: "Lined up", icon: <LayoutGrid className="size-3.5" /> }, { id: "scatter", label: "Scattered", icon: <Shuffle className="size-3.5" /> }]} />
          {!cu.scatter && (
            <>
              <Slider label="Gap" unit="mm" min={0} max={15} step={0.1} def={D0.shell.custom.gap} value={cu.gap} onChange={(v) => upC({ gap: v })}
                tip="Plain wall between neighbouring tiles, both across and up." />
              <Slider label="Offset" min={0} max={1} step={0.05} def={D0.shell.custom.offset} value={cu.offset} onChange={(v) => upC({ offset: v })} format={(v) => (v === 0 ? "none" : `${Math.round(v * 100)}%`)}
                tip="Shifts every other column (or row) by part of a tile, for a staggered look. 50% puts each tile halfway between its neighbours." />
              {cu.offset > 0 && (
                <Segmented value={cu.shift} onChange={(k) => upC({ shift: k })}
                  options={[{ id: "cols", label: "Shift columns" }, { id: "rows", label: "Shift rows" }]} />
              )}
            </>
          )}
          {cu.scatter && (
            <>
              <Slider label="Amount" min={0.05} max={1.5} step={0.05} def={D0.shell.custom.amount} value={cu.amount} onChange={(v) => upC({ amount: v })} format={(v) => `${Math.round(v * 100)}%`}
                tip="How much of the wall gets covered. 100% places as many as a lined-up grid would; more than that lets them overlap." />
              <Slider label="Rotation" unit="°" min={0} max={180} step={5} def={D0.shell.custom.spin} value={cu.spin} onChange={(v) => upC({ spin: v })}
                tip="How far each copy can turn either way. 0 keeps them all upright." />
              <Slider label="Size variety" min={0} max={1} step={0.05} def={D0.shell.custom.sizeMix} value={cu.sizeMix} onChange={(v) => upC({ sizeMix: v })} format={(v) => `${Math.round(v * 100)}%`}
                tip="Mixes in smaller copies. At 100% the smallest are about half the full size." />
              <Btn onClick={() => upC({ seed: (cu.seed % 9999) + 1 })}><Shuffle className="size-3.5" />Shuffle positions</Btn>
            </>
          )}
        </Section>
      )}
      {s.texture !== "smooth" && (
        <Section title="Adjust the pattern">
          <Slider label={s.texture === "custom" ? "Tile width" : "Size"} unit="mm" min={isWallPattern(s.texture) ? naturalPeriod(s.texture) / 2 : 1.5} max={s.texture === "custom" ? 40 : 14} step={0.1} def={naturalPeriod(s.texture)} value={s.period} onChange={(v) => up({ period: v })} />
          <Slider label="Depth" unit="mm" min={0.2} max={2} step={0.05} def={D0.shell.depth} value={s.depth} onChange={(v) => up({ depth: v })} tip="How far the pattern stands out from the wall." />
          {s.texture === "swirl" && <Slider label="Twist" min={-3} max={3} step={0.05} def={1} value={s.twist} onChange={(v) => up({ twist: v })} format={(v) => `${v.toFixed(2)} turns`} />}
          {s.texture === "custom" && !cu.scatter && s.cover === "full" && <Slider label="Rows" min={0} max={8} step={1} def={0} value={cu.rows} onChange={(v) => upC({ rows: v })} format={(v) => (v === 0 ? "auto" : `${v}`)} tip="How many times the pattern repeats from bottom to top. Auto keeps the tile's own proportions." />}
        </Section>
      )}
      {s.texture !== "smooth" && (
        <Fold title="Print detail">
          <Slider label="Detail" min={1} max={5} step={1} def={D0.shell.detail} value={s.detail} onChange={(v) => up({ detail: v })} format={(v) => ["Light", "Normal", "Fine", "Finer", "Finest"][v - 1] ?? `${v}`}
            tip="Higher keeps small patterns crisp, but makes a bigger file that takes longer to build." />
        </Fold>
      )}
    </>
  );
}

/* ---------------- Depth ---------------- */
const STYLES: { id: ReliefStyle; label: string; bars: number[] }[] = [
  { id: "steps", label: "Stairs", bars: [3, 5, 7, 9] },
  { id: "flat", label: "Even", bars: [5, 5, 5, 5] },
  { id: "pop", label: "Puffy", bars: [10, 10, 10, 10] },
  { id: "inlay", label: "Flat", bars: [1, 1, 1, 1] },
];
/** How far the picture's colours stand up from the button. */
function DepthSection({ d, set }: { d: Design; set: SetD }) {
  const up = useUpd(set, "relief");
  const r = d.relief;
  return (
    <Section title="Raised colours">
      <div className="grid grid-cols-4 gap-2">
        {STYLES.map((s) => (
          <Tile key={s.id} active={r.style === s.id} onClick={() => up({ style: s.id })} label={s.label}>
            <div aria-hidden className="flex h-7 items-end gap-0.5">{s.bars.map((b, i) => <span key={i} className={cx("w-2", s.id === "pop" ? "rounded-t-full" : "rounded-t-sm")} style={{ height: b * 2.6, background: ["#fb923c", "#ef4444", "#8b5cf6", "#3b82f6"][i] }} />)}</div>
          </Tile>
        ))}
      </div>
      {r.style !== "inlay" && <Slider label="Height" unit="mm" min={0.2} max={3} step={0.05} def={D0.relief.height} value={r.height} onChange={(v) => up({ height: v })} />}
    </Section>
  );
}

/* ---------------- Switch ---------------- */
export function SwitchPanel({ d, set, art, preview, onPreview, depth, onDepth, mxName, onMxName }: PanelProps & {
  preview: SwitchView | null; onPreview: (view: SwitchView) => void;
  depth: number; onDepth: (depth: number) => void;
  mxName: SwitchName; onMxName: (name: SwitchName) => void;
}) {
  const maxDepth = Math.min(d.fit.travel, MX_STROKE);
  const up = useUpd(set, "mech");
  const m = d.mech;
  return (
    <>
      <Section title="Look inside" action={<span className="rounded-lg bg-sunk px-2 py-1 text-[11px] font-semibold text-muted">Preview only</span>}>
        <div className="flex rounded-xl bg-sunk p-1">
          {([["cutaway", "Cutaway"], ["isolated", "Switch only"], ["exploded", "Exploded"]] as const).map(([id, label]) =>
            <button type="button" key={id} aria-pressed={preview === id} onClick={() => onPreview(id)}
              className={cx("flex-1 rounded-lg py-2 text-xs font-semibold", preview === id ? "bg-panel text-ink shadow-sm" : "text-muted hover:text-ink")}>{label}</button>)}
        </div>
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold">MX {mxName} · {switches[mxName].type}</span>
          <div className="flex gap-1" role="group" aria-label="Cherry MX stem colour and sound">
            {(Object.keys(switches) as SwitchName[]).map(name => (
              <button type="button" key={name} title={name} aria-label={name} aria-pressed={mxName === name} onClick={() => onMxName(name)}
                className={cx("size-5 rounded-full border border-black/15", name === mxName && "ring-2 ring-accent ring-offset-1 ring-offset-panel")}
                style={{ backgroundColor: switches[name].color }} />
            ))}
          </div>
        </div>
        {(preview === "cutaway" || preview === "isolated") &&
          <Slider label="Press depth" unit="mm" min={0} max={maxDepth} step={.1} def={0} value={Math.min(depth, maxDepth)} onChange={onDepth} />}
        <p className="text-xs text-muted">Drag to rotate or use Play to press. Exports contain only the printed parts.</p>
        {m.kind === "stem" && !d.fit.mxClearance && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-100">
          The slim base overlaps the reference switch’s {d.under.floor > .761 ? "pins and centre peg" : "pins"}. Check clearance before printing.
        </p>}
      </Section>
      <Section title="How the button attaches">
        <div className="grid grid-cols-2 gap-2">
          {([["stem", "Stem", "The button plugs straight onto the switch."], ["dome", "Dome cap", "A keycap under the button. Taller, with less wobble."]] as const).map(([id, name, hint]) => (
            <button key={id} type="button" aria-pressed={m.kind === id}
              // A fitted picture is built around its stem, so a dome makes it the raised type.
              onClick={() => set((dd) => ({ ...dd, mech: { ...dd.mech, kind: id }, ...(id === "dome" && art && edgePicture(dd) && { fit: { ...dd.fit, guide: true } }) }))}
              className={cx("rounded-2xl border-2 p-3 text-left transition", m.kind === id ? "border-accent bg-accent-soft" : "border-transparent bg-sunk hover:border-line-2")}>
              <div className="text-sm font-bold">{name}</div>
              <div className="mt-0.5 text-[11px] leading-snug text-ink-2">{hint}</div>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Switch position">
        <Toggle label="Auto-centre" checked={m.auto} onChange={(v) => up({ auto: v, x: 0, y: 0 })} tip="Keeps the switch in the middle of the shape, or the nearest spot to the middle where it fits." />
        {!m.auto && (
          <>
            <Slider label="Shift left / right" unit="mm" min={-30} max={30} step={0.1} value={m.x} onChange={(v) => up({ x: v })} />
            <Slider label="Shift down / up" unit="mm" min={-30} max={30} step={0.1} value={m.y} onChange={(v) => up({ y: v })} />
          </>
        )}
        <p className="text-xs text-muted">Tip: drag the dashed box in the Flat view.</p>
      </Section>
    </>
  );
}

/* ---------------- Charm ---------------- */
export function CharmPanel({ d, set, model }: PanelProps) {
  const up = useUpd(set, "charm");
  const c = d.charm;
  const upC = useUpd(set, "colors");
  // top-down preview of the outline with the loop
  const ob = model ? (() => { const pts = model.outline.flat(); const xs = pts.map((p) => p.X / 1000), ys = pts.map((p) => p.Y / 1000); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; })() : null;
  return (
    <>
      <Section title="Keychain loop">
        <Toggle label="Add a loop" checked={c.on} onChange={on => set(prev => ({
          ...prev, charm: { ...prev.charm, on }, sculpt: { ...prev.sculpt, magnet: false },
        }))} />
        {c.on && model && ob && (
          <div className="flex items-center gap-4">
            <div className="relative size-28 shrink-0 cursor-crosshair rounded-2xl bg-sunk"
              onPointerDown={(e) => {
                const el = e.currentTarget, r = el.getBoundingClientRect();
                const go = (ev: PointerEvent | React.PointerEvent) => up({ angle: Math.round((Math.atan2(-(ev.clientY - r.top - r.height / 2), ev.clientX - r.left - r.width / 2) * 180) / Math.PI) });
                go(e);
                const mv = (ev: PointerEvent) => go(ev), u = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", u); };
                window.addEventListener("pointermove", mv); window.addEventListener("pointerup", u);
              }}>
              <svg viewBox={`${(ob.x0 + ob.x1) / 2 - Math.max(ob.x1 - ob.x0, ob.y1 - ob.y0) * 0.8} ${-(ob.y0 + ob.y1) / 2 - Math.max(ob.x1 - ob.x0, ob.y1 - ob.y0) * 0.8} ${Math.max(ob.x1 - ob.x0, ob.y1 - ob.y0) * 1.6} ${Math.max(ob.x1 - ob.x0, ob.y1 - ob.y0) * 1.6}`} className="pointer-events-none size-full">
                <path d={toSvgD(model.outline)} fill={d.colors.shell} stroke="#0003" strokeWidth={0.6} />
                {model.charm.length > 0 && <path d={toSvgD(model.charm)} fill={d.colors.charm} stroke="#0004" strokeWidth={0.5} fillRule="evenodd" />}
              </svg>
              <span className="absolute bottom-1 left-0 right-0 text-center text-[9px] font-semibold text-muted">drag to move</span>
            </div>
            <div className="flex-1 space-y-2 text-xs text-muted">
              <p>Drag to place the loop. Its sloped underside grows out from the wall for support-free printing with the base flat on the bed.</p>
              <ColorPick label="Loop colour" value={d.colors.charm} onChange={(v) => upC({ charm: v })} />
            </div>
          </div>
        )}
        {c.on && (
          <>
            <Slider label="Where" unit="°" min={-180} max={180} def={D0.charm.angle} value={c.angle} onChange={(v) => up({ angle: v })} />
            <Slider label="Height on the side" min={0} max={1} step={0.01} def={D0.charm.lift} value={c.lift} onChange={(v) => up({ lift: v })} format={(v) => (v < 0.02 ? "bottom" : v > 0.98 ? "top" : `${Math.round(v * 100)}%`)}
              tip="At the bottom the loop rests on the print bed. Raise it to add a sloping underside." />
            <Slider label="Ring size" unit="mm" min={3.5} max={9} step={0.1} def={D0.charm.ring} value={c.ring} onChange={(v) => up({ ring: v })} />
            <Slider label="Slot size" unit="mm" min={1.2} max={Math.max(1.3, c.ring - 1.2)} step={0.1} def={D0.charm.hole} value={Math.min(c.hole, c.ring - 1.2)} onChange={(v) => up({ hole: v })} tip="Adjusts the curved slot for a split ring. The opening leaves at least 1.2 mm on each side." />
            <Slider label="Tip thickness" unit="mm" min={2} max={10} step={0.1} def={D0.charm.thick} value={c.thick} onChange={(v) => up({ thick: v })} />
          </>
        )}
      </Section>
    </>
  );
}

/* ---------------- Underside ---------------- */
export function UndersidePanel({ d, set, model }: PanelProps) {
  const up = useUpd(set, "under");
  const u = d.under;
  const [draft, setDraft] = useState<string | null>(null);
  const ob = model ? (() => { const pts = model.outline.flat(); const xs = pts.map((p) => p.X / 1000), ys = pts.map((p) => p.Y / 1000); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; })() : null;
  return (
    <>
      <div className="m-4 rounded-2xl border border-line bg-panel-2 p-4">
        <div className="mb-1 text-[13px] font-bold">The bottom of your clicker</div>
        <p className="text-xs leading-relaxed text-muted">This is the face that sits on the table. Hide a little message here (a name, a date, “made with love”) and add dimples for rubber feet so it doesn&apos;t slide. This is how it looks when you flip it over:</p>
        {model && ob && (
          <div className="mt-3 grid place-items-center rounded-xl bg-sunk p-3">
            <svg viewBox={`${-ob.x1 - 4} ${-ob.y1 - 4} ${ob.x1 - ob.x0 + 8} ${ob.y1 - ob.y0 + 8}`} className="h-36 w-full">
              {/* seen from below: mirrored left/right */}
              <g transform="scale(-1,1)">
                <path d={toSvgD(model.outline)} fill={baseColor(d, model)} stroke="#0003" strokeWidth={0.5} />
                {model.magnet.length > 0 && <path d={toSvgD(model.magnet)} fill="#0004" stroke="#0005" strokeWidth={.3} />}
                {model.feet.length > 0 && <path d={toSvgD(model.feet)} fill="#0002" />}
                {model.engraving.open.length > 0 && <path d={toSvgD(model.engraving.open)} fill={shadeOf(baseColor(d, model))} />}
                {model.engraving.inks.map((k, i) => <path key={i} d={toSvgD(k.paths)} fill={k.color} />)}
              </g>
            </svg>
          </div>
        )}
      </div>
      <Section title="Secret message" hint="Set into the bottom. It reads the right way round when you flip the clicker." action={isProFeature("message") && <ProBadge />}>
        {/* The draft keeps typing smooth while MakerLab confirms Pro. */}
        <textarea rows={2} aria-label="Secret message" value={draft ?? u.text} onChange={(e) => { setDraft(e.target.value); up({ text: e.target.value }); }} onBlur={() => setDraft(null)} placeholder="e.g. made with love ♥"
          className="w-full resize-none rounded-xl border border-line bg-panel px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-accent/40" style={{ fontFamily: `"${u.font}"` }} />
        <div className="flex flex-wrap gap-1.5">
          {["made with ♥", "2026", "for you", "click me"].map((w) => <button key={w} type="button" onClick={() => up({ text: w })} className="rounded-lg border border-line bg-panel px-2.5 py-1 text-xs hover:border-accent">{w}</button>)}
        </div>
        <FontPicker value={u.font} onChange={(f) => up({ font: f })} />
        <Slider label="Letter size" unit="mm" min={2} max={14} step={0.1} def={D0.under.size} value={u.size} onChange={(v) => up({ size: v })} />
        <UnderStyle shell={baseColor(d, model)} look={u} onChange={up} />
        <Slider label="Depth" unit="mm" min={0.2} max={Math.max(0.3, u.floor - 0.4)} step={0.05} def={D0.under.depth} value={Math.min(u.depth, u.floor - 0.4)} onChange={(v) => up({ depth: v })} tip="How deep the letters and colours go into the base. It can't go deeper than the floor allows." />
      </Section>
      <Fold title="Position and spacing">
        <Slider label="Left / right" unit="mm" min={-25} max={25} step={0.1} def={0} value={u.x} onChange={(x) => up({ x })} />
        <Slider label="Down / up" unit="mm" min={-25} max={25} step={0.1} def={0} value={u.y} onChange={(y) => up({ y })} />
        <Slider label="Rotate" unit="°" min={-180} max={180} def={0} value={u.rot} onChange={(rot) => up({ rot })} />
        <Slider label="Bend" unit="°" min={-180} max={180} def={0} value={u.curve} onChange={(curve) => up({ curve })} />
        <Slider label="Letter spacing" unit="mm" min={-1} max={4} step={0.05} def={D0.under.spacing} value={u.spacing} onChange={(spacing) => up({ spacing })} />
      </Fold>
      <Section title="Base">
        <Toggle label="Dimples for rubber feet" icon={isProFeature("feet") && <ProBadge />} checked={u.feet} onChange={(v) => up({ feet: v })} tip="Four shallow 8 mm round pockets. Stick small rubber bumpers in them so the clicker doesn't slide on the desk." />
        <Slider label="Floor thickness" unit="mm" min={1} max={4} step={0.1} def={D0.under.floor} value={u.floor} onChange={(v) => up({ floor: v })} tip="How thick the bottom of the shell is. Thicker = sturdier and allows deeper engraving." />
      </Section>
    </>
  );
}

/* ---------------- Fit ---------------- */
function StackDiagram({ d, model }: { d: Design; model: Model | null }) {
  if (!model) return null;
  const { shellH, lidZ, lidT } = model.dims;
  const total = lidZ + lidT, H = 190, k = (H - 22) / total, Y = (z: number) => H - 10 - z * k;
  const dome = d.mech.kind === "dome";
  // socket: clicker-base (dome set) or clicker-base2 (stem set); switch housing from plate to top
  const plate = model.dims.plateZ;
  const sk = { bot: 0, top: plate + (dome ? 6 : 1.4), w: dome ? 52 : 40, plate, house: plate + 6.6 };
  const capZ = sk.house + d.fit.seat, capH = dome ? 10 : 4.2;
  const inset = d.fit.guide;
  const gh = model.dims.guideH;
  // labels with leader lines, nudged apart so they never overlap
  const raw = [
    { y: Y(lidZ + lidT / 2), t: "Button top", ax: 154 },
    { y: (Y(lidZ) + Y(shellH)) / 2, t: `Press gap ${d.fit.travel.toFixed(1)} mm`, ax: 164, bold: true },
    { y: Y(capZ + capH / 2), t: dome ? "Dome cap" : "Plug", ax: dome ? 108 : 100 },
    { y: Y((sk.plate + sk.house) / 2), t: "Switch", ax: 113 },
    { y: Y((sk.bot + sk.top) / 2), t: "Socket", ax: 95 + sk.w / 2 },
    { y: Y(shellH * 0.25), t: `Shell ${shellH.toFixed(1)} mm`, ax: 150 },
  ].sort((a, b) => a.y - b.y);
  const labels: (typeof raw[number] & { ly: number })[] = [];
  for (const l of raw) labels.push({ ...l, ly: Math.max(l.y, (labels.at(-1)?.ly ?? -99) + 15) });
  return (
    <svg viewBox={`0 0 290 ${H}`} className="w-full rounded-xl bg-sunk">
      <rect x="40" y={Y(shellH)} width="110" height={shellH * k} rx="5" fill="#e9e4da" stroke="#0002" />
      <rect x="49" y={Y(shellH)} width="92" height={(shellH - model.dims.floorZ) * k} fill="var(--sunk)" />
      <rect x={95 - sk.w / 2} y={Y(sk.top)} width={sk.w} height={(sk.top - sk.bot) * k} rx="2" fill="#cfc8bb" />
      <rect x="77" y={Y(sk.house)} width="36" height={(sk.house - sk.plate) * k} rx="2" fill="#26262c" />
      <rect x={dome ? 82 : 87} y={Y(capZ + capH)} width={dome ? 26 : 16} height={capH * k} rx="3" fill={dome && !d.fit.fuse ? "#fdfcf8" : model.lidColor} stroke="#0003" />
      {inset && <>
        <rect x="51" y={Y(lidZ)} width="5" height={gh * k} fill={model.lidColor} />
        <rect x="134" y={Y(lidZ)} width="5" height={gh * k} fill={model.lidColor} />
      </>}
      <rect x={inset ? 51 : 36} y={Y(lidZ + lidT)} width={inset ? 88 : 118} height={lidT * k} rx="3" fill={model.lidColor} />
      <path d={`M164 ${Y(lidZ)}V${Y(shellH)}M160 ${Y(lidZ)}h8M160 ${Y(shellH)}h8`} stroke="var(--accent)" strokeWidth="2" />
      {labels.map((l) => (
        <g key={l.t}>
          <path d={`M${l.ax} ${l.y}L${l.ax + 6} ${l.y}L190 ${l.ly}H194`} fill="none" stroke={l.bold ? "var(--accent)" : "var(--line-2)"} strokeWidth="1" />
          <text x="197" y={l.ly + 3.5} fontSize="10" fill={l.bold ? "var(--ink)" : "var(--ink-2)"} fontWeight={l.bold ? 700 : 500}>{l.t}</text>
        </g>
      ))}
    </svg>
  );
}

export function TolerancePanel({ d, set, model, art }: PanelProps) {
  const up = useUpd(set, "fit");
  const f = d.fit;
  const picture = !d.starter && !!art && d.shape.id === "traced";
  const fitted = picture && edgePicture(d) && d.mech.kind === "stem";
  const setF = (p: Partial<Design["fit"]>) => up({ ...p, preset: "custom" });
  return (
    <>
      <Section title="How tight the parts fit">
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(FIT_PRESETS) as (keyof typeof FIT_PRESETS)[]).map((k) => (
            <button key={k} type="button" aria-pressed={f.preset === k} onClick={() => up({ ...FIT_PRESETS[k].v, ...(d.starter && k === "standard" && starterFit(d.starter)), preset: k })}
              className={cx("relative rounded-xl border-[1.5px] p-2.5 text-left transition", f.preset === k ? "border-accent bg-accent-soft" : "border-line bg-panel hover:border-line-2")}>
              {f.preset === k && <Check className="absolute right-2 top-2 size-3.5 text-accent" />}
              <div className="text-[13px] font-bold">{FIT_PRESETS[k].label}</div>
              <div className="mt-0.5 text-[10.5px] leading-snug text-ink-2">{FIT_PRESETS[k].hint}</div>
            </button>
          ))}
        </div>
        <p className="text-xs text-ink-2">Not sure? Leave it on Standard.</p>
        <Toggle label="Auto-grow to fit the switch" checked={f.autoGrow} onChange={(v) => up({ autoGrow: v })}
          tip="When a shape is too small or too thin for the switch, the clicker grows a little by itself instead of showing an error." />
      </Section>
      <Fold title="Inner wall">
        {/* on a picture clicker this wall is what the Raised type is made of, so it is chosen there */}
        {picture
          ? <p className="text-xs text-ink-2">{f.guide ? "Part of the Raised clicker type. It keeps the button straight." : "Only the Raised clicker type has an inner wall. Choose it under Custom."}</p>
          : <Toggle label="Inner wall" checked={f.guide} onChange={(v) => up({ guide: v })} tip="A wall under the button that slides down inside the shell, so the button stays straight and doesn't wobble." />}
        {f.guide && (
          <>
            <Slider label="Goes in by" unit="mm" min={1} max={8} step={0.5} def={D0.fit.guideDepth} value={f.guideDepth} onChange={(v) => setF({ guideDepth: v })} tip="How far the wall reaches into the shell when the button is not pressed." />
            {d.shell.fill && model && model.dims.guideH < f.guideDepth + (d.starter && d.mech.kind === "stem" ? 0 : f.travel) - .01 &&
              <Note>The filled shell limits the wall to {model.dims.guideH.toFixed(2)} mm.</Note>}
            <Slider label="Wall thickness" unit="mm" min={1.2} max={3} step={0.1} def={D0.fit.guideWall} value={f.guideWall} onChange={(v) => setF({ guideWall: v })} />
          </>
        )}
      </Fold>
      <Fold title="Press depth">
        <Slider label="Press depth" unit="mm" min={3.6} max={7} step={0.05} def={d.starter ? starterFit(d.starter).travel : D0.fit.travel} value={f.travel} onChange={(v) => setF({ travel: v })}
          tip="Room for the button to move down. The switch moves 4 mm, so keep it a bit more than that." />
        {!d.starter && !fitted && <StackDiagram d={d} model={model} />}
      </Fold>
      <Fold title="Fine tuning">
        <p className="text-xs text-ink-2">Only needed if a test print came out too tight or too loose.</p>
        <Slider label="Gap around button" unit="mm" min={0.2} max={1.5} step={0.05} def={d.starter ? starterFit(d.starter).skirtGap : D0.fit.skirtGap} value={f.skirtGap} onChange={(v) => setF({ skirtGap: v })} tip="Space on each side between the button and the shell. Increase it if the button rubs." />
        <Slider label="Switch hole" min={0.96} max={1.06} step={0.005} def={1} value={f.sockScale} onChange={(v) => setF({ sockScale: v })} format={(v) => `${(v * 100).toFixed(1)}%`} tip="Go above 100% if the switch is hard to push in, below if it falls out." />
        <Slider label="Stem hole" min={0.96} max={1.06} step={0.005} def={1} value={f.capScale} onChange={(v) => setF({ capScale: v })} format={(v) => `${(v * 100).toFixed(1)}%`} tip="Go above 100% if the button is too tight on the switch, below if it's loose." />
        <Slider label="Button seat" unit="mm" min={-1} max={2} step={0.05} def={D0.fit.seat} value={f.seat} onChange={(v) => setF({ seat: v })} tip="Moves the button up or down on the switch. Raise it if the button hits the switch body." />
        {/* a cone stands its switch on a solid foot, which always uses the MX socket */}
        {d.starter !== "icecream" && <Toggle label="Room for switch pins" checked={f.mxClearance} onChange={mxClearance => up({ mxClearance })}
          tip="Shapes the socket around the pins and clips of a Cherry MX switch and lifts it off the floor. Export checks the fit again." />}
        {d.mech.kind === "dome" && <Toggle label="Print dome cap joined to the button" checked={f.fuse} onChange={(v) => up({ fuse: v })} tip="Prints the dome and the button as one piece." />}
        {d.mech.kind === "dome" && !f.fuse && <ColorPick label="Dome cap" value={d.colors.cap} onChange={(cap) => set((dd) => ({ ...dd, colors: { ...dd.colors, cap } }))} />}
      </Fold>
    </>
  );
}

/* ---------------- Project ---------------- */
export function ProjectPanel({ d, set, model, onSave, onOpen, onSaveFile, onOpenFile, onStl, name, setName }: PanelProps & { onSave: () => void; onOpen: () => void; onSaveFile: () => void; onOpenFile: () => void; onStl: () => void; name: string; setName: (s: string) => void }) {
  const { filaments: cols } = useContext(PaletteContext);
  const plate = d.colors.plate;
  const setPlate = (v: string) => set((dd) => ({ ...dd, colors: { ...dd.colors, plate: v } }));
  return (
    <>
      <Section title="Project">
        <div><Label>Name</Label><input value={name} onChange={(e) => setName(e.target.value)} className="mt-2 w-full rounded-xl border border-line bg-panel px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-accent/40" /></div>
        <div className="grid grid-cols-2 gap-2">
          <Btn variant="outline" disabled={!model} onClick={onSave}>Save</Btn>
          <Btn variant="outline" onClick={onOpen}>Open</Btn>
          <Btn variant="outline" onClick={onSaveFile}>Save to a file</Btn>
          <Btn variant="outline" onClick={onOpenFile}>Open a file</Btn>
        </div>
        <Note>Save keeps your clicker in this browser. A file is a backup you can move to another device.</Note>
        <Btn variant="soft" className="w-full" disabled={!model} onClick={onStl}>Download STL pack (zip)</Btn>
      </Section>
      {model && (
        <Section title="Print summary">
          <div className="flex flex-wrap gap-1.5">{cols.map((c) => <span key={c} className="flex items-center gap-1.5 rounded-full bg-sunk py-1 pl-1 pr-2.5 font-mono text-[11px]"><span className="size-4 rounded-full border border-black/10" style={{ background: c }} />{c}</span>)}</div>
          <Note>{cols.length} filament colour{cols.length === 1 ? "" : "s"} · {model.dims.w.toFixed(0)} × {model.dims.d.toFixed(0)} × {model.dims.top.toFixed(0)} mm assembled.</Note>
          <ul className="list-disc space-y-1.5 pl-4 text-xs text-ink-2">
            {model.parts.some(p => p.upright) ? <>
              <li>Print the shell upright and the cap picture side up.</li>
              <li>{d.relief.stemPad ? "Remove the small round support disc under the cap after printing." : "Support the recessed stem in your slicer and remove supports after printing."}</li>
              <li>Clear the cross opening, seat the MX switch in the shell and press the cap onto it.</li>
            </> : d.starter ? <>
              <li>{d.mech.kind === "stem" ? "Print upright with the rim and centre post on the bed. Check bridging inside the pocket and support any raised loop or handle." : "Print upright. Support the underside of the sculpted top and any raised loop or handle."}</li>
              <li>Keep supports clear of the switch socket and stem hole. Check the fit before assembly.</li>
              <li>Seat the MX switch in the shell and press the top onto the stem.</li>
            </> : <>
            <li>Print the shell upright, no supports.</li>
            <li>Print the button top flat side down.</li>
            <li>Push an MX switch into the socket, press the keycap onto the stem, glue the button top on.</li>
            </>}
          </ul>
        </Section>
      )}
      <Fold title="Print bed colour">
        <div className="flex items-center gap-2">
          <div className="flex-1"><ColorPick label="Print bed" value={plate === "auto" ? "#2b2e34" : plate} onChange={setPlate} /></div>
          <Btn variant={plate === "auto" ? "primary" : "outline"} onClick={() => setPlate("auto")}>Auto</Btn>
        </div>
        <p className="text-xs text-ink-2">Only changes the preview.</p>
      </Fold>
      <Section title="About"><p className="text-xs text-muted">Artwork tracing by <b>image-to-svg</b> (github.com/Amethesh/image-to-svg). Everything runs in your browser.</p></Section>
    </>
  );
}
