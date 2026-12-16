"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, Sparkles } from "lucide-react";
import { FONT_GROUPS, previewFont } from "@/lib/fonts";
import { cx } from "./ui";

/** Searchable Google-font picker; every row is drawn in its own face. */
export default function FontPicker({ value, onChange }: { value: string; onChange: (f: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { previewFont(value); }, [value]);
  useEffect(() => {
    if (!open) return;
    FONT_GROUPS.forEach((g) => g.fonts.forEach(previewFont));
    const h = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("pointerdown", h);
    return () => window.removeEventListener("pointerdown", h);
  }, [open]);
  const groups = useMemo(() => FONT_GROUPS.map((g) => ({ ...g, fonts: g.fonts.filter((f) => f.toLowerCase().includes(q.toLowerCase())) })).filter((g) => g.fonts.length), [q]);
  const custom = q.trim() && !FONT_GROUPS.some((g) => g.fonts.some((f) => f.toLowerCase() === q.trim().toLowerCase()));

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between rounded-xl border border-line bg-panel px-3 py-2.5 text-left hover:border-line-2">
        <span className="text-base" style={{ fontFamily: `"${value}"` }}>{value}</span>
        <ChevronDown className="size-4 text-muted" />
      </button>
      {open && (
        <div className="pop-in absolute left-0 right-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-line bg-panel shadow-soft">
          <div className="flex items-center gap-2 border-b border-line px-3 py-2">
            <Search className="size-4 text-muted" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search or type any Google Font…" className="w-full bg-transparent text-sm outline-none" />
          </div>
          <div className="scroll-thin max-h-72 overflow-y-auto p-1.5">
            {custom && (
              <button type="button" onClick={() => { onChange(q.trim().replace(/\b\w/g, (c) => c.toUpperCase())); setOpen(false); }}
                className="mb-1 flex w-full items-center gap-2 rounded-lg bg-grape-soft px-2.5 py-2 text-left text-sm font-semibold text-ink">
                <Sparkles className="size-4 text-grape" /> Use “{q.trim()}” from Google Fonts
              </button>
            )}
            {groups.map((g) => (
              <div key={g.label} className="mb-1">
                <div className="px-2.5 pb-1 pt-2 text-[10px] font-bold uppercase tracking-widest text-muted">{g.label}</div>
                {g.fonts.map((f) => (
                  <button key={f} type="button" onClick={() => { onChange(f); setOpen(false); }}
                    className={cx("flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-sunk", f === value && "bg-accent-soft")}>
                    <span className="text-[17px]" style={{ fontFamily: `"${f}"` }}>{f}</span>
                    <span className="text-[10px] text-muted">Aa</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
