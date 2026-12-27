"use client";
import dynamic from "next/dynamic";
import { STARTERS } from "@/lib/starters";
import { useRef, useState } from "react";
import { Image as ImageIcon, Smile, Type, UploadCloud, Eye, EyeOff, Merge, Trash2, Loader2, RefreshCw, MousePointerClick, Undo2 } from "lucide-react";
import type { Model } from "@/lib/build";
import { TRACE_PRESETS, type Artwork, type TracePreset } from "@/lib/types";
import { artworkFromFile, colorOf, makeTwemoji, makeArtwork, retrace, rgbHex, wordToPng } from "@/lib/vectorize";
import { visibleLayers } from "@/lib/colors";
import type { Project } from "@/lib/starterKits";
import { loadFont } from "@/lib/fonts";
import { Btn, ColorPick, Fold, Section, Slider, Toggle, cx, Note } from "./ui";
import { PictureDetailsPanel, PictureStylePanel, SizeSlider, type SetD } from "./panels";
import FontPicker from "./FontPicker";

const EmojiPicker = dynamic(() => import("./EmojiPicker"), {
  loading: () => <p className="py-6 text-center text-xs text-muted">Loading emoji…</p>,
});

type Src = "photo" | "emoji" | "word";
const SOURCES: { id: Src; label: string; icon: React.ReactNode }[] = [
  { id: "photo", label: "Picture", icon: <ImageIcon className="size-5" /> },
  { id: "emoji", label: "Emoji", icon: <Smile className="size-5" /> },
  { id: "word", label: "Word art", icon: <Type className="size-5" /> },
];

interface Props {
  model: Model | null;
  /** the model is catching up with the last change */
  building: boolean;
  set: SetD;
  project: Project;
  setArt: (a: Artwork | null) => void;
  /** a brand-new picture */
  onNewArt: (a: Artwork) => void;
  /** start picking single pieces of the picture in the view */
  onPickPieces: () => void;
}

export default function ArtworkPanel({ model, building, set, project, setArt, onNewArt, onPickPieces }: Props) {
  const { design, art } = project, { starter } = design;
  const [src, setSrc] = useState<Src>("photo");
  const [busy, setBusy] = useState<{ stage: string; pct: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [word, setWord] = useState({ text: "Yay!", font: "Lilita One", color: "#ff5a3c", outline: "#ffffff" });
  const [nColors, setNColors] = useState<number | null>(null);
  // A picture that came from elsewhere, such as a starter or undo, leaves no half-made change or old error behind.
  const [seen, setSeen] = useState(art?.src);
  if (seen !== art?.src) { setSeen(art?.src); setNColors(null); setErr(null); }
  const file = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  const progress = (stage: string, pct: number) => setBusy({ stage, pct });
  const run = async (f: () => Promise<Artwork>, fresh = true) => {
    if (busy) return;
    setErr(null); setBusy({ stage: "Reading picture", pct: 0.01 });
    try {
      const a = await f();
      setNColors(null);
      if (fresh) onNewArt(a);
      else setArt(a);
    } catch (e) { setErr(String((e as Error).message ?? e)); }
    setBusy(null);
  };
  const fromFile = (f: File) => run(() => artworkFromFile(f, progress));
  const re = (change: Parameters<typeof retrace>[1]) => art && run(() => retrace(art, change, progress), false);
  const kept = art ? visibleLayers(art).map((l) => l.idx) : [];

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pb-3 pt-3">
        <div className="grid grid-cols-3 gap-1.5">
          {SOURCES.map((s) => (
            <button key={s.id} type="button" aria-pressed={src === s.id} onClick={() => setSrc(s.id)}
              className={cx("flex flex-col items-center gap-1 rounded-xl border py-2 text-[10px] font-semibold transition",
                src === s.id ? "border-accent bg-accent text-white shadow-[0_6px_14px_-8px_color-mix(in_srgb,var(--accent)_90%,transparent)]" : "border-line bg-panel text-ink-2 hover:border-line-2")}>
              {s.icon}{s.label}
            </button>
          ))}
        </div>
      </div>

      <fieldset disabled={!!busy} className="scroll-thin min-w-0 flex-1 overflow-y-auto">
        <div className="px-4 pb-4">
          {starter && <p className="mb-3 text-xs text-ink-2">This makes a new clicker from your own picture, in place of {STARTERS[starter].name}. You can undo it.</p>}
          {src === "photo" && (
            <div
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) fromFile(f); }}
              className={cx("flex items-center gap-1 rounded-2xl border-[1.5px] border-dashed transition", drag ? "border-accent bg-accent-soft" : "border-line-2 hover:border-accent hover:bg-accent-soft/50")}
            >
              <button type="button" onClick={() => file.current?.click()} className={cx("min-w-0 flex-1 rounded-2xl", art ? "flex items-center gap-3 p-2.5 text-left" : "p-4 text-center")}>
                {art ? (
                  <span className="checker grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={art.src} alt="" className="max-h-16 object-contain" />
                  </span>
                ) : <UploadCloud className="mx-auto mb-2 size-9 text-accent" />}
                <span>
                  <span className="block text-[14px] font-bold">{art ? "Change picture" : "Drop a picture or SVG"}</span>
                  <span className="block text-xs text-ink-2">{art ? "Click, drop or paste" : "or click · PNG, JPG, WebP, SVG · paste works too"}</span>
                </span>
              </button>
              {art && <button type="button" title="Remove picture" aria-label="Remove picture" onClick={() => setArt(null)} className="mr-2 grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunk hover:text-red-500"><Trash2 className="size-4" /></button>}
              <input ref={file} type="file" accept="image/*,.svg" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) fromFile(f); e.target.value = ""; }} />
            </div>
          )}
          {src === "emoji" && (
            <EmojiPicker busy={!!busy} selected={art?.twemoji}
              onPick={(hexcode, label) => {
                run(() => makeTwemoji(hexcode, label, progress));
              }} />
          )}
          {src === "word" && (
            <div className="space-y-3">
              <textarea value={word.text} onChange={(e) => setWord({ ...word, text: e.target.value })} rows={2}
                className="w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-lg outline-none focus:ring-2 focus:ring-accent/40" style={{ fontFamily: `"${word.font}"` }} />
              <FontPicker value={word.font} onChange={(f) => setWord({ ...word, font: f })} />
              <div className="grid grid-cols-2 gap-2">
                <ColorPick label="Fill" value={word.color} onChange={(c) => setWord({ ...word, color: c })} />
                <ColorPick label="Outline" value={word.outline} onChange={(c) => setWord({ ...word, outline: c })} />
              </div>
              <Btn variant="primary" className="w-full" onClick={() => run(async () => {
                await loadFont(word.font); await document.fonts.ready;
                return makeArtwork(await wordToPng(word.text, word.font, word.color, word.outline), "word art", "wordart", "logo", 4, progress);
              })}>Use as artwork</Btn>
            </div>
          )}
          {busy && (
            <div className="mt-4 rounded-2xl bg-sunk p-3">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold"><Loader2 className="size-4 animate-spin text-accent" />{busy.stage}…</div>
              <div className="h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-gradient-to-r from-accent-2 to-accent transition-all" style={{ width: `${Math.max(4, busy.pct * 100)}%` }} /></div>
            </div>
          )}
          {err && <div className="mt-3"><Note tone="warn">{err}</Note></div>}
        </div>
        {!starter && (
          <>
            <Section title="Size and colours">
              <SizeSlider d={design} set={set} model={model} />
              {art ? (
                <>
                  <div role="group" aria-label="Picture colours" className="grid grid-cols-7 gap-1.5">
                    {kept.map((i) => <ColorPick key={i} compact value={colorOf(art, i)} onChange={(c) => setArt({ ...art, recolor: { ...art.recolor, [i]: c } })} />)}
                  </div>
                  {art.engine !== "svg" && (
                    <Slider label="Number of colours" min={2} max={24} def={art.colors} value={nColors ?? art.colors} onChange={setNColors}
                      tip="How many colours the picture is split into. Changing it traces the picture again, which clears your colour and piece edits." />
                  )}
                  {nColors !== null && nColors !== art.colors && (
                    <div className="pop-in flex gap-2">
                      <Btn variant="primary" className="flex-1" onClick={() => { re({ colors: nColors }); setNColors(null); }}>
                        <RefreshCw className="size-4" />Use {nColors} colours
                      </Btn>
                      <Btn variant="ghost" onClick={() => setNColors(null)}>Cancel</Btn>
                    </div>
                  )}
                  {art.svgFallback && <Note tone="warn">This SVG uses effects that can&apos;t be kept as they are, so it was traced like a photo.</Note>}
                </>
              ) : <ColorPick label="Button" value={design.colors.lid} onChange={(lid) => set((dd) => ({ ...dd, colors: { ...dd.colors, lid } }))} />}
            </Section>
            <PictureStylePanel d={design} set={set} art={art} model={model} building={building} />
            <PictureDetailsPanel d={design} set={set} art={art} />
            {art && <Fold title="Edit colours"><PictureColours art={art} setArt={setArt} onPickPieces={onPickPieces} /></Fold>}
            {art && (art.engine !== "svg" || art.borderLabel >= 0) && (
              <Fold title="Picture clean-up">
                {art.borderLabel >= 0 && (
                  <Toggle label="Remove background" checked={art.dropBg} onChange={(v) => re({ dropBg: v })}
                    tip="Removes the colour around the picture. The same colour inside the picture, like the white of an eye, stays." />
                )}
                {art.engine !== "svg" && <>
                  <div role="group" aria-label="Kind of picture" className="flex flex-wrap gap-1.5">
                    {(Object.keys(TRACE_PRESETS) as TracePreset[]).map((p) => (
                      <button key={p} type="button" aria-pressed={art.preset === p} onClick={() => re({ preset: p })}
                        className={cx("rounded-full px-3 py-1 text-xs font-semibold transition", art.preset === p ? "bg-ink text-panel" : "bg-sunk text-ink-2 hover:bg-line")}>
                        {TRACE_PRESETS[p].label}
                      </button>
                    ))}
                  </div>
                  <Slider label="Smooth lines" min={0} max={4} value={art.smoothing} onChange={(v) => re({ smoothing: v })} />
                  <Toggle label="Remove shadows" checked={!!art.removeShadows} onChange={(v) => re({ removeShadows: v })}
                    tip="Evens out drop shadows and shading, so they don't become extra colours. This traces the picture again, which clears your colour and piece edits." />
                </>}
              </Fold>
            )}
            {art && src !== "photo" && (
              <div className="p-4">
                <Btn variant="ghost" className="w-full text-red-500" onClick={() => setArt(null)}><Trash2 className="size-4" />Remove picture</Btn>
              </div>
            )}
          </>
        )}
        {!art && !busy && src === "photo" && <p className="px-5 py-4 text-center text-xs text-muted">Transparent PNGs trace best.</p>}
      </fieldset>
    </div>
  );
}

/** The picture's colours: recolour, merge, hide or raise each one. */
function PictureColours({ art, setArt, onPickPieces }: {
  art: Artwork; setArt: (a: Artwork) => void; onPickPieces: () => void;
}) {
  const [mergeFrom, setMergeFrom] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const re = async (change: Parameters<typeof retrace>[1]) => {
    if (busy) return;
    setBusy(true); setErr(null);
    try { setArt(await retrace(art, change, () => {})); } catch (e) { setErr(String((e as Error).message ?? e)); }
    setBusy(false);
  };
  const kept = visibleLayers(art).map((l) => l.idx);
  const total = art.palette.reduce((s, p) => s + p.count, 0);
  const removed = art.pieces?.filter((e) => e.hide).length ?? 0;
  const restore = () => setArt({ ...art, pieces: (art.pieces ?? []).map((e) => { if (!e.hide) return e; const m = { ...e }; delete m.hide; return m; }) });
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      <Btn variant="primary" className="w-full" onClick={onPickPieces}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <MousePointerClick className="size-4" />}Edit one piece in the view
      </Btn>
      {removed > 0 && (
        <Btn className="w-full" onClick={restore}><Undo2 className="size-4" />Bring back {removed} removed {removed === 1 ? "piece" : "pieces"}</Btn>
      )}
          {mergeFrom !== null && <Note tone="fun">Pick the colour to merge <b>{colorOf(art, mergeFrom)}</b> into… <button className="underline" onClick={() => setMergeFrom(null)}>cancel</button></Note>}
          {err && <Note tone="warn">{err}</Note>}
          <div className="space-y-2">
            {art.palette.map((p, i) => {
              const removed = art.mapping[i] === -1, merged = art.mapping[i] !== i && !removed;
              if (merged) return null;
              const share = (p.count / total) * 100;
              return (
                <div key={i} className={cx("rounded-2xl border p-2 transition", mergeFrom !== null && mergeFrom !== i && !removed ? "cursor-pointer border-grape bg-grape-soft" : "border-line", removed && "opacity-45")}
                  onClick={() => { if (mergeFrom !== null && mergeFrom !== i && !removed) { re({ mapping: art.mapping.map((t) => (t === mergeFrom ? i : t)) }); setMergeFrom(null); } }}>
                  <div className="flex items-center gap-2">
                    <div className="w-10"><ColorPick compact value={colorOf(art, i)} onChange={(c) => setArt({ ...art, recolor: { ...art.recolor, [i]: c } })} /></div>
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-[11px] uppercase">{colorOf(art, i)}{art.recolor[i] && <span className="ml-1 text-muted line-through">{rgbHex(p)}</span>}</div>
                      <div className="mt-1 h-1 overflow-hidden rounded-full bg-sunk"><div className="h-full rounded-full" style={{ width: `${Math.max(2, share)}%`, background: colorOf(art, i) }} /></div>
                    </div>
                    <button type="button" disabled={removed} title="Merge into another colour" onClick={(e) => { e.stopPropagation(); setMergeFrom(i); }} className="rounded-lg p-1.5 text-muted hover:bg-sunk hover:text-ink"><Merge className="size-4" /></button>
                    <button type="button" title={removed ? "Bring back" : "Remove this colour"} onClick={(e) => { e.stopPropagation(); re({ mapping: art.mapping.map((t, j) => (j === i ? (removed ? i : -1) : t)) }); }} className="rounded-lg p-1.5 text-muted hover:bg-sunk hover:text-ink">
                      {removed ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </button>
                  </div>
                  {!removed && kept.includes(i) && (
                    <div className="mt-2 flex items-center gap-2 pl-1">
                      <span className="w-14 text-[10px] font-semibold text-muted">Height</span>
                      <input type="range" className="range" min={0} max={3} step={0.1} value={art.lift[i] ?? 0} style={{ ["--pct" as string]: `${((art.lift[i] ?? 0) / 3) * 100}%` }}
                        onChange={(e) => setArt({ ...art, lift: { ...art.lift, [i]: +e.target.value } })} onClick={(e) => e.stopPropagation()} />
                      <span className="w-10 text-right font-mono text-[10px]">{(art.lift[i] ?? 0).toFixed(1)}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
    </fieldset>
  );
}
