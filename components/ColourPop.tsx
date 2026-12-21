"use client";
import { RotateCcw, Trash2, X, Plus, PaintBucket, MousePointerClick } from "lucide-react";
import type { Artwork, ElementOverride, PieceEdit } from "@/lib/types";
import { colorOf, visibleLayers } from "@/lib/colors";
import { Slider, cx } from "./ui";

const partKeyFor = (q: { idx: number; piece: number }) => `art-${q.idx}-p${q.piece}`;

/** The card that opens when pieces of the picture are clicked (Flat or 3D view). Only those pieces change. */
export default function ColourPop({ art, picked, setArt, multi, setMulti, onClose, elementOverrides, onSyncOverrides }: {
  art: Artwork; picked: { idx: number; piece: number }[]; setArt: (a: Artwork) => void;
  multi: boolean; setMulti: (v: boolean) => void; onClose: () => void;
  elementOverrides?: Record<string, ElementOverride>;
  onSyncOverrides?: (partKeys: string[], ch: Partial<PieceEdit>) => void;
}) {
  const list = art.pieces ?? [];
  const sel = picked.filter((q) => list[q.piece]);
  const n = sel.length;
  const first = n ? list[sel[0].piece] : undefined;
  const effColor = (q: { idx: number; piece: number }) => elementOverrides?.[partKeyFor(q)]?.color ?? list[q.piece].color;
  const effLift = (q: { idx: number; piece: number }) => elementOverrides?.[partKeyFor(q)]?.lift ?? list[q.piece].lift ?? 0;
  const base = first ? colorOf(art, first.idx) : "#cccccc";
  const cur = n ? effColor(sel[0]) ?? base : base;
  const same = sel.every((q) => (effColor(q) ?? colorOf(art, q.idx)).toLowerCase() === cur.toLowerCase());
  const anyColor = sel.some((q) => Boolean(effColor(q)));
  const palette = visibleLayers(art).map((l) => colorOf(art, l.idx));
  const on = new Set(sel.map((q) => q.piece));
  const edit = (ch: Partial<PieceEdit>) => {
    setArt({
      ...art,
      pieces: list.map((x, i) => {
        if (!on.has(i)) return x;
        const m = { ...x, ...ch };
        if (!m.color || m.color.toLowerCase() === colorOf(art, x.idx).toLowerCase()) delete m.color;
        return m;
      }),
    });
    onSyncOverrides?.(sel.map(partKeyFor), ch);
  };
  const everyPiece = () => {
    const chosen = n === 1 ? effColor(sel[0]) : undefined;
    if (n !== 1 || !first || !chosen) return;
    const m = { ...first }; delete m.color;
    setArt({ ...art, recolor: { ...art.recolor, [first.idx]: chosen }, pieces: list.map((x, i) => (i === sel[0].piece ? m : x)) });
    onSyncOverrides?.([partKeyFor(sel[0])], { color: undefined });
  };
  const lift = n ? effLift(sel[0]) : 0;

  return (
    <div className="pop-in w-[300px] rounded-2xl border border-line bg-panel p-4 shadow-soft" onPointerDown={(ev) => ev.stopPropagation()}>
      <div className="flex items-center gap-3">
        <span className="relative size-9 shrink-0">
          {sel.slice(0, 3).reverse().map((q, i, arr) => (
            <span key={q.piece} className="absolute size-9 rounded-xl border border-black/10 shadow-inner"
              style={{ background: list[q.piece].color ?? colorOf(art, q.idx), transform: `translate(${(arr.length - 1 - i) * -3}px, ${(arr.length - 1 - i) * -3}px)` }} />
          ))}
          {!n && <span className="absolute inset-0 rounded-xl border border-dashed border-line-2" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-bold text-ink">{n === 1 ? "This piece" : `${n} pieces`}</div>
          <div className="font-mono text-[11px] uppercase text-muted">{!n ? "click pieces to add them" : same ? cur : "mixed colours"}</div>
        </div>
        <button type="button" onClick={onClose} title="Close" className="grid size-7 place-items-center rounded-lg text-muted transition hover:bg-sunk hover:text-ink"><X className="size-4" /></button>
      </div>

      <button type="button" onClick={() => setMulti(!multi)}
        className={cx("mt-3 flex w-full items-center justify-center gap-2 rounded-xl border-[1.5px] px-3 py-2 text-xs font-bold transition",
          multi ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-2 hover:border-line-2 hover:text-ink")}>
        <MousePointerClick className="size-3.5" />{multi ? "Selecting: click pieces to add or drop them" : "Select more pieces"}
      </button>
      {!multi && <p className="mt-1.5 text-center text-[10.5px] text-muted">Tip: Shift- or Ctrl-click also adds pieces</p>}

      <div className={cx("mt-4 text-[11px] font-semibold text-muted", !n && "opacity-40")}>Colour for {n === 1 ? "just this piece" : "these pieces"}</div>
      <div className={cx("mt-2 flex flex-wrap items-center gap-2", !n && "pointer-events-none opacity-40")}>
        {palette.map((c, k) => {
          const hit = same && c.toLowerCase() === cur.toLowerCase();
          return (
            <button key={k} type="button" onClick={() => edit({ color: c })} title={c}
              className={cx("grid size-9 place-items-center rounded-full border text-[11px] font-bold transition hover:scale-105", hit ? "ring-2 ring-accent ring-offset-2 ring-offset-panel" : "border-black/10")}
              style={{ background: c, color: lum(c) > 0.6 ? "#18171c" : "#fff" }}>
              {k + 1}
            </button>
          );
        })}
        <label title="Any colour" className="relative grid size-9 cursor-pointer place-items-center rounded-full bg-[conic-gradient(#f87171,#fbbf24,#a3e635,#22d3ee,#818cf8,#f472b6,#f87171)] p-[3px] transition hover:scale-105">
          <span className="grid size-full place-items-center rounded-full bg-panel"><Plus className="size-3.5 text-ink-2" /></span>
          <input type="color" value={cur} onChange={(ev) => edit({ color: ev.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
        <button type="button" disabled={!anyColor} onClick={() => edit({ color: undefined })}
          className="flex items-center gap-1.5 text-xs font-medium text-ink-2 transition hover:text-ink disabled:opacity-40">
          <RotateCcw className="size-3.5" />Original colour{n === 1 && <span className="size-3.5 rounded-full border border-black/10" style={{ background: base }} />}
        </button>
        {n === 1 && (
          <button type="button" disabled={!first?.color} onClick={everyPiece} title="Use this colour on every piece that had the same colour"
            className="flex items-center gap-1.5 text-xs font-medium text-ink-2 transition hover:text-ink disabled:opacity-40">
            <PaintBucket className="size-3.5" />Apply to all same-colour pieces
          </button>
        )}
      </div>

      <div className={cx("mt-4 border-t border-line pt-4", !n && "pointer-events-none opacity-40")}>
        <Slider label="Raise" unit="mm" min={0} max={3} step={0.1} def={0} value={lift} onChange={(v) => edit({ lift: v })}
          tip="Lifts the picked pieces higher so they stand out on the button." />
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
        <span className="text-[11px] text-muted">{n} picked</span>
        <button type="button" disabled={!n} onClick={() => { edit({ hide: true }); onClose(); }}
          className="flex items-center gap-1.5 whitespace-nowrap rounded-full bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-600 transition hover:bg-red-500/20 disabled:opacity-40 dark:text-red-300">
          <Trash2 className="size-3.5" />{n > 1 ? `Remove ${n} pieces` : "Remove piece"}
        </button>
      </div>
    </div>
  );
}

function lum(hex: string) {
  const n = parseInt(hex.slice(1, 7), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
