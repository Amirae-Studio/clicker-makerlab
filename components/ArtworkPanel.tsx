"use client";
import dynamic from "next/dynamic";
import Image from "next/image";
import { isCollectible, isIceCream, STARTERS, STARTER_IDS, type Starter } from "@/lib/starters";
import { useRef, useState } from "react";
import { Box, Check, Image as ImageIcon, Smile, Type, Sticker, UploadCloud, Eye, EyeOff, Merge, Trash2, Loader2, RefreshCw, MousePointerClick, Undo2 } from "lucide-react";
import type { Design } from "@/lib/types";
import type { Model } from "@/lib/build";
import { TRACE_PRESETS, type Artwork, type TracePreset, type Tracer } from "@/lib/types";
import { artworkFromFile, colorOf, makeTwemoji, makeArtwork, makeSvg, retrace, rgbHex, wordToPng } from "@/lib/vectorize";
import { visibleLayers } from "@/lib/colors";
import { STICKERS } from "@/lib/stickers";
import { loadFont } from "@/lib/fonts";
import { Btn, ColorPick, Section, Segmented, Slider, Toggle, cx, Note } from "./ui";
import FontPicker from "./FontPicker";

const EmojiPicker = dynamic(() => import("./EmojiPicker"), {
  loading: () => <p className="py-6 text-center text-xs text-muted">Loading emoji…</p>,
});

type Src = "photo" | "emoji" | "word" | "sticker";
const SOURCES: { id: Src; label: string; icon: React.ReactNode }[] = [
  { id: "photo", label: "Picture", icon: <ImageIcon className="size-5" /> },
  { id: "emoji", label: "Emoji", icon: <Smile className="size-5" /> },
  { id: "word", label: "Word art", icon: <Type className="size-5" /> },
  { id: "sticker", label: "Starters", icon: <Sticker className="size-5" /> },
];

interface Props {
  starter: Starter | null;
  onStarter: (id: Starter) => void;
  tracer: Tracer;
  setTracer: (tracer: Tracer) => void;
  art: Artwork | null;
  setArt: (a: Artwork | null) => void;
  /** a brand-new picture */
  onNewArt: (a: Artwork) => void;
  /** settings shown right under the picture (depth, top) */
  children?: React.ReactNode;
}

export default function ArtworkPanel({ starter, onStarter, art, setArt, onNewArt, tracer, setTracer, children }: Props) {
  const [src, setSrc] = useState<Src>(starter ? "sticker" : "photo");
  const [editing, setEditing] = useState(!!starter);
  const scrollPane = useRef<HTMLFieldSetElement>(null);
  const [gallery, setGallery] = useState<"models" | "stickers">("models");
  const [busy, setBusy] = useState<{ stage: string; pct: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [word, setWord] = useState({ text: "Yay!", font: "Lilita One", color: "#ff5a3c", outline: "#ffffff" });
  const [nColors, setNColors] = useState<number | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const alternate = useRef<Artwork | null>(null);
  const [drag, setDrag] = useState(false);

  const progress = (stage: string, pct: number) => setBusy({ stage, pct });
  const run = async (f: () => Promise<Artwork>, fresh = true) => {
    if (busy) return;
    setErr(null); setBusy({ stage: "Reading picture", pct: 0.01 });
    try {
      const a = await f();
      setNColors(null);
      if (fresh) {
        alternate.current = null;
        onNewArt(a);
      } else setArt(a);
    } catch (e) { setErr(String((e as Error).message ?? e)); }
    setBusy(null);
  };
  const fromFile = (f: File) => run(() => artworkFromFile(f, progress, tracer));
  const re = (change: Parameters<typeof retrace>[1]) => art && run(() => retrace(art, change, progress), false);
  const kept = art ? visibleLayers(art).map((l) => l.idx) : [];
  const active = art?.engine ?? (art ? "custom" : tracer);
  const chooseTracer = (engine: Tracer) => {
    setTracer(engine);
    if (!art || active === engine || active === "svg") return;
    run(async () => {
      const cached = alternate.current;
      const match = cached && cached.src === art.src && (cached.engine ?? "custom") === engine &&
        cached.preset === art.preset && cached.colors === art.colors && cached.smoothing === art.smoothing;
      const result = match ? cached : await retrace(art, { engine }, progress);
      alternate.current = art;
      return result;
    }, false);
  };
  const switcher = active !== "svg" && (
    <Segmented<Tracer> value={active} onChange={chooseTracer}
      options={[{ id: "custom", label: "Custom" }, { id: "vtracer", label: "VTracer" }]} />
  );

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pb-3 pt-3">
        <div className="grid grid-cols-4 gap-1.5">
          {SOURCES.map((s) => (
            <button key={s.id} type="button" onClick={() => { setSrc(s.id); setEditing(false); }}
              className={cx("flex flex-col items-center gap-1 rounded-xl border py-2 text-[10px] font-semibold transition",
                src === s.id ? "border-accent bg-accent text-white shadow-[0_6px_14px_-8px_color-mix(in_srgb,var(--accent)_90%,transparent)]" : "border-line bg-panel text-ink-2 hover:border-line-2")}>
              {s.icon}{s.label}
            </button>
          ))}
        </div>
      </div>

      <fieldset ref={scrollPane} disabled={!!busy} className="scroll-thin min-w-0 flex-1 overflow-y-auto">
        <div className="px-4 pb-4">
          {starter && (src !== "sticker" || gallery === "stickers") &&
            <p className="mb-3 text-xs text-ink-2">Adding artwork will replace {STARTERS[starter].name} with a picture clicker.</p>}
          {src === "photo" && (
            <div
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) fromFile(f); }}
              onClick={() => file.current?.click()}
              className={cx("cursor-pointer rounded-2xl border-[1.5px] border-dashed p-4 text-center transition", drag ? "border-accent bg-accent-soft" : "border-line-2 hover:border-accent hover:bg-accent-soft/50")}
            >
              {art ? (
                <div className="checker mx-auto mb-3 grid h-28 w-full place-items-center overflow-hidden rounded-2xl">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={art.src} alt="" className="max-h-28 object-contain" />
                </div>
              ) : <UploadCloud className="mx-auto mb-2 size-9 text-accent" />}
              <div className="text-[14px] font-bold">{art ? "Swap picture" : "Drop a picture or SVG"}</div>
              <div className="text-xs text-muted">or click · PNG, JPG, WebP, SVG · paste works too</div>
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
                return makeArtwork(await wordToPng(word.text, word.font, word.color, word.outline), "word art", "wordart", "logo", 4, progress, tracer);
              })}>Use as artwork</Btn>
            </div>
          )}
          {src === "photo" && !starter && !art && (
            <button type="button" className="mt-3 flex w-full items-center gap-3 rounded-xl bg-sunk px-3 py-2 text-left text-[13px] font-semibold hover:bg-line"
              onClick={() => { setSrc("sticker"); setGallery("models"); }}>
              <Image src="/starters/bunny.png" alt="" width={54} height={45} unoptimized />
              Browse 3D starters
              <Box className="ml-auto size-4" />
            </button>
          )}
          {src === "sticker" && (
            <div className="space-y-3">
              <Segmented value={gallery} onChange={setGallery} options={[
                { id: "models", label: "3D clickers", icon: <Box className="size-4" /> },
                { id: "stickers", label: "Stickers", icon: <Sticker className="size-4" /> },
              ]} />
              {gallery === "models" && editing && starter ? (
                <Btn variant="outline" className="w-full" onClick={() => setEditing(false)}>
                  <Box className="size-4" /> Browse all 3D clickers
                </Btn>
              ) : gallery === "models" ? (
                <>
                  <p className="text-xs text-ink-2">Choose a complete clicker to replace this design. You can undo the change.</p>
                  {["Ice cream clickers", "Collectible characters", "More 3D clickers"].map((heading, group) => (
                    <section key={heading} className="space-y-2">
                      <h3 className="text-[13px] font-bold">{heading}</h3>
                      <div className="grid grid-cols-2 gap-2">
                        {STARTER_IDS.filter(id => (isIceCream(id) ? 0 : isCollectible(id) ? 1 : 2) === group).map(id => {
                          const item = STARTERS[id];
                          return (
                            <button key={id} type="button" aria-pressed={starter === id} onClick={() => {
                              onStarter(id);
                              setEditing(true);
                              scrollPane.current?.scrollTo(0, 0);
                            }}
                              className={cx("group relative overflow-hidden rounded-2xl border-2 text-[12px] font-bold transition",
                                starter === id ? "border-accent bg-accent-soft text-accent" : "border-line hover:border-line-2")}>
                              <span className="grid place-items-center py-1.5" style={{ backgroundColor: item.background }}>
                                <Image src={`/starters/${id}.png`} width={108} height={90} unoptimized alt=""
                                  className="drop-shadow-[0_5px_4px_#57273826] transition-transform group-hover:scale-105" />
                              </span>
                              <span className="block py-1.5">{item.name}</span>
                              {starter === id && <Check className="absolute right-1.5 top-1.5 size-5 rounded-full bg-accent p-1 text-white" />}
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {STICKERS.map((s) => (
                    <button key={s.id} type="button" onClick={() => run(() => makeSvg(s.svg, s.label, "sticker", progress))}
                      className="rounded-2xl bg-sunk p-2 text-[11px] font-semibold text-ink-2 transition hover:-translate-y-0.5 hover:bg-line">
                      <span className="mb-1 block h-14" dangerouslySetInnerHTML={{ __html: s.svg.replace("<svg ", '<svg width="100%" height="100%" ') }} />
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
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
        {children}

        {!art && src === "photo" && <Section title="Image tracer">{switcher}</Section>}
        {art && (
          <>
            {active === "svg" ? (
              <Section title="Original SVG" hint="Using the original paths and fills.">
                <div className="flex flex-wrap gap-1">
                  {kept.map(i => <span key={i} title={colorOf(art, i)} className="size-5 rounded-full border border-black/10" style={{ background: colorOf(art, i) }} />)}
                </div>
              </Section>
            ) : (
              <Section title="Image tracer" hint="Switch tracers to compare the same picture.">
                {switcher}
                {art.svgFallback && <Note tone="warn">This SVG uses effects or detail that need raster tracing.</Note>}
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(TRACE_PRESETS) as TracePreset[]).map((p) => (
                    <button key={p} type="button" onClick={() => re({ preset: p })}
                      className={cx("rounded-full px-3 py-1 text-xs font-semibold transition", art.preset === p ? "bg-ink text-panel" : "bg-sunk text-ink-2 hover:bg-line")}>
                      {TRACE_PRESETS[p].label}
                    </button>
                  ))}
                </div>
                <Slider label="Colours" min={2} max={24} def={4} value={nColors ?? art.colors} onChange={setNColors} tip="How many colours to split the picture into. Change it, then press Re-analyse." />
                {nColors !== null && nColors !== art.colors && (
                  <div className="pop-in flex gap-2">
                    <Btn variant="primary" className="flex-1 justify-center" onClick={() => { re({ colors: nColors }); setNColors(null); }}>
                      <RefreshCw className="size-4" />Re-analyse with {nColors} colours
                    </Btn>
                    <Btn variant="ghost" onClick={() => setNColors(null)}>Cancel</Btn>
                  </div>
                )}
                {(active === "custom" || TRACE_PRESETS[art.preset].o.mode === "curves") &&
                  <Slider label="Curve smoothing" min={0} max={4} value={art.smoothing} onChange={(v) => re({ smoothing: v })} />}
              </Section>
            )}
            <div className="px-4 pb-4">
              <Btn variant="ghost" className="w-full text-red-500" onClick={() => setArt(null)}><Trash2 className="size-4" />Remove picture</Btn>
            </div>
          </>
        )}
        {!art && !busy && src === "photo" && <p className="px-5 py-4 text-center text-xs text-muted">Transparent PNGs trace best.</p>}
      </fieldset>
    </div>
  );
}

/** The picture's colours: recolour, merge, hide or raise each one. Plus the colour of the top itself. */
export function ArtColoursPanel({ art, setArt, d, set, model, onPickPieces }: {
  art: Artwork | null; setArt: (a: Artwork) => void; d: Design; set: (f: (d: Design) => Design) => void; model: Model | null;
  /** start picking single pieces of the picture in the view */
  onPickPieces: () => void;
}) {
  const [mergeFrom, setMergeFrom] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const re = async (change: Parameters<typeof retrace>[1]) => {
    if (!art || busy) return;
    setBusy(true); setErr(null);
    try { setArt(await retrace(art, change, () => {})); } catch (e) { setErr(String((e as Error).message ?? e)); }
    setBusy(false);
  };
  const base = model?.regions.some((r) => r.base);
  const kept = art ? visibleLayers(art).map((l) => l.idx) : [];
  const total = art ? art.palette.reduce((s, p) => s + p.count, 0) : 1;
  const removed = art?.pieces?.filter((e) => e.hide).length ?? 0;
  const restore = () => art && setArt({ ...art, pieces: (art.pieces ?? []).map((e) => { if (!e.hide) return e; const m = { ...e }; delete m.hide; return m; }) });
  return (
    <fieldset disabled={busy} className="min-w-0">
      {art && (
        <Section title="Pieces">
          <p className="text-xs text-muted">Click any piece of the picture in the view to recolour, raise or remove just that piece.</p>
          <Btn variant="primary" className="w-full justify-center" onClick={onPickPieces}><MousePointerClick className="size-4" />Pick pieces</Btn>
          {removed > 0 && (
            <Btn className="w-full justify-center" onClick={restore}><Undo2 className="size-4" />Bring back {removed} removed {removed === 1 ? "piece" : "pieces"}</Btn>
          )}
          {art.borderLabel >= 0 && (
            <Toggle label="Remove background" checked={art.dropBg} onChange={(v) => re({ dropBg: v })}
              tip="Removes the colour around the picture. The same colour inside the picture, like the white of an eye, stays." />
          )}
        </Section>
      )}
      {art ? (
        <Section title={`${kept.length} ${kept.length === 1 ? "colour" : "colours"}`}
          action={busy ? <Loader2 className="size-4 animate-spin text-accent" /> : undefined}>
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
                      <span className="w-14 text-[10px] font-semibold text-muted">Extra lift</span>
                      <input type="range" className="range" min={0} max={3} step={0.1} value={art.lift[i] ?? 0} style={{ ["--pct" as string]: `${((art.lift[i] ?? 0) / 3) * 100}%` }}
                        onChange={(e) => setArt({ ...art, lift: { ...art.lift, [i]: +e.target.value } })} onClick={(e) => e.stopPropagation()} />
                      <span className="w-10 text-right font-mono text-[10px]">{(art.lift[i] ?? 0).toFixed(1)}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Section>
      ) : (
        <div className="px-4 pt-4"><Note>Add a picture to recolour it here.</Note></div>
      )}
      <Section title="Top">
        {base
          ? <Note>The top is the picture&apos;s own colour. Turn off <b>Picture is the top</b> in Picture to choose another.</Note>
          : <ColorPick label="Top colour" value={d.colors.lid} onChange={(v) => set((dd) => ({ ...dd, colors: { ...dd.colors, lid: v } }))} />}
      </Section>
    </fieldset>
  );
}
