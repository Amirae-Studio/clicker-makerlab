"use client";
import { RotateCcw, Trash2, X, Plus, PaintBucket } from "lucide-react";
import type { Artwork, PieceEdit } from "@/lib/types";
import { colorOf } from "@/lib/vectorize";
import { Slider, cx } from "./ui";

/** The card that opens when a piece of the picture is clicked (Flat or 3D view). Only that piece changes. */
export default function ColourPop({ art, idx, piece, setArt, onClose }: {
  art: Artwork; idx: number; piece: number; setArt: (a: Artwork) => void; onClose: () => void;
}) {
  const list = art.pieces ?? [];
  const e: PieceEdit | undefined = list[piece];
  if (!e) return null;
  const base = colorOf(art, idx);
  const cur = e.color ?? base;
  const palette = art.layers.map((l) => colorOf(art, l.idx));
  const edit = (ch: Partial<PieceEdit>) => {
    const n = { ...e, ...ch };
    if (n.color && n.color.toLowerCase() === base.toLowerCase()) delete n.color;
    setArt({ ...art, pieces: list.map((x, i) => (i === piece ? n : x)) });
  };
  const everyPiece = () => {
    if (!e.color) return;
    const n = { ...e }; delete n.color;
    setArt({ ...art, recolor: { ...art.recolor, [idx]: e.color }, pieces: list.map((x, i) => (i === piece ? n : x)) });
  };

  return (
    <div className="pop-in w-[300px] rounded-2xl border border-line bg-panel p-4 shadow-soft" onPointerDown={(ev) => ev.stopPropagation()}>
      <div className="flex items-center gap-3">
        <span className="size-9 shrink-0 rounded-xl border border-black/10 shadow-inner" style={{ background: cur }} />
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink-2">This piece</div>
          <div className="font-mono text-[11px] uppercase text-muted">{cur}</div>
        </div>
        <button type="button" onClick={onClose} title="Close" className="grid size-7 place-items-center rounded-lg text-muted transition hover:bg-sunk hover:text-ink"><X className="size-4" /></button>
      </div>

      <div className="mt-4 text-[11px] font-semibold text-muted">Colour for just this piece</div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {palette.map((c, n) => {
          const on = c.toLowerCase() === cur.toLowerCase();
          return (
            <button key={n} type="button" onClick={() => edit({ color: c })} title={c}
              className={cx("grid size-9 place-items-center rounded-full border text-[11px] font-bold transition hover:scale-105", on ? "ring-2 ring-accent ring-offset-2 ring-offset-panel" : "border-black/10")}
              style={{ background: c, color: lum(c) > 0.6 ? "#18171c" : "#fff" }}>
              {n + 1}
            </button>
          );
        })}
        <label title="Any colour" className="relative grid size-9 cursor-pointer place-items-center rounded-full bg-[conic-gradient(#f87171,#fbbf24,#a3e635,#22d3ee,#818cf8,#f472b6,#f87171)] p-[3px] transition hover:scale-105">
          <span className="grid size-full place-items-center rounded-full bg-panel"><Plus className="size-3.5 text-ink-2" /></span>
          <input type="color" value={cur} onChange={(ev) => edit({ color: ev.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
        <button type="button" disabled={!e.color} onClick={() => edit({ color: undefined })}
          className="flex items-center gap-1.5 text-xs font-medium text-ink-2 transition hover:text-ink disabled:opacity-40">
          <RotateCcw className="size-3.5" />Original colour <span className="size-3.5 rounded-full border border-black/10" style={{ background: base }} />
        </button>
        <button type="button" disabled={!e.color} onClick={everyPiece} title="Use this colour on every piece that had the same colour"
          className="flex items-center gap-1.5 text-xs font-medium text-ink-2 transition hover:text-ink disabled:opacity-40">
          <PaintBucket className="size-3.5" />Apply to all same-colour pieces
        </button>
      </div>

      <div className="mt-4 border-t border-line pt-4">
        <Slider label="Raise" unit="mm" min={0} max={3} step={0.1} def={0} value={e.lift ?? 0} onChange={(v) => edit({ lift: v })}
          tip="Lifts just this piece higher so it stands out on the button." />
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
        <span className="text-[11px] text-muted">Click another piece</span>
        <button type="button" onClick={() => { edit({ hide: true }); onClose(); }}
          className="flex items-center gap-1.5 whitespace-nowrap rounded-full bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-600 transition hover:bg-red-500/20 dark:text-red-300">
          <Trash2 className="size-3.5" />Remove piece
        </button>
      </div>
    </div>
  );
}

function lum(hex: string) {
  const n = parseInt(hex.slice(1, 7), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
