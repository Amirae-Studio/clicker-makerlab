"use client";
import { createContext, useContext, useId, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Pipette, RotateCcw } from "lucide-react";
import { pickerPalette } from "@/lib/colors";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/** A titled group of controls. `hint` is accepted for older call sites but not shown: panels stay short. */
export function Section({ title, children, action }: { title: string; hint?: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="border-b border-line px-4 py-4 last:border-b-0">
      <div className="mb-3 flex min-h-7 items-center justify-between gap-2">
        <h3 className="text-[13.5px] font-bold text-ink">{title}</h3>
        {action}
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

/** Click-to-open help bubble (rendered in a portal so panels never clip it). */
export function Tip({ children, title }: { children: ReactNode; title?: string }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!at) return;
    const h = (e: PointerEvent) => { if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setAt(null); };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") setAt(null); };
    window.addEventListener("pointerdown", h); window.addEventListener("keydown", k);
    return () => { window.removeEventListener("pointerdown", h); window.removeEventListener("keydown", k); };
  }, [at]);
  return (
    <>
      <button ref={btn} type="button" aria-label="What is this?"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation(); e.preventDefault();
          if (at) return setAt(null);
          const r = e.currentTarget.getBoundingClientRect();
          setAt({ x: Math.min(window.innerWidth - 276, Math.max(8, r.left - 12)), y: r.bottom + 8 });
        }}
        className={cx("relative z-10 grid size-[17px] shrink-0 place-items-center rounded-full border text-[10px] font-bold transition",
          at ? "border-accent bg-accent text-white" : "border-line-2 bg-panel text-muted hover:border-accent hover:text-accent")}>?</button>
      {at && typeof document !== "undefined" && createPortal(
        <div ref={pop} className="pop-in fixed z-[100] w-[264px] rounded-2xl border border-line bg-panel p-3.5 text-[12px] leading-relaxed text-ink-2 shadow-soft" style={{ left: at.x, top: Math.min(at.y, window.innerHeight - 200) }}>
          {title && <div className="mb-1 text-[13px] font-bold text-ink">{title}</div>}
          {children}
        </div>,
        document.body,
      )}
    </>
  );
}

export function Label({ children, tip }: { children: ReactNode; tip?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-2">
      {children}
      {tip && <Tip title={typeof children === "string" ? children : undefined}>{tip}</Tip>}
    </span>
  );
}

/** The house slider: a pill with the label inside, tick marks, a bar thumb, the value on the right and a reset button. */
export function Slider({ label, value, min, max, step = 1, unit = "", tip, onChange, format, def }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string; tip?: ReactNode;
  onChange: (v: number) => void; format?: (v: number) => string; def?: number;
}) {
  const [first] = useState(value);
  const base = def ?? first;
  const t = Math.max(0, Math.min(1, (value - min) / (max - min || 1)));
  const dec = step < 1 ? (step < 0.1 ? 2 : 1) : 0;
  const [draft, setDraft] = useState<string | null>(null);
  const lab = useRef<HTMLSpanElement>(null), val = useRef<HTMLSpanElement>(null);
  const [edge, setEdge] = useState<[number, number]>([64, 56]);
  useLayoutEffect(() => {
    const l = (lab.current?.offsetWidth ?? 50) + 26, r = (val.current?.offsetWidth ?? 40) + 24;
    if (Math.abs(l - edge[0]) > 0.5 || Math.abs(r - edge[1]) > 0.5) setEdge([l, r]);
  }, [edge, label, tip, draft, format, value, unit]);
  const [L, R] = edge;
  const pos = `calc(${L}px + (100% - ${L + R}px) * ${t})`;
  const shown = format ? format(value) : `${value.toFixed(dec)}`;
  const commit = () => { const n = parseFloat(draft ?? ""); if (!isNaN(n)) onChange(Math.min(max, Math.max(min, n))); setDraft(null); };
  const dirty = Math.abs(value - base) > step / 2;
  return (
    <div className="flex items-center gap-1.5">
      <div className="pill-slider relative h-11 min-w-0 flex-1 rounded-xl bg-[var(--sl-bg)]"
        onDoubleClick={() => !format && setDraft(value.toFixed(dec))}>
        <div className="pointer-events-none absolute inset-y-0 left-0 rounded-l-xl bg-[var(--sl-fill)]" style={{ width: pos }} />
        <div className="pointer-events-none absolute top-1/2 flex -translate-y-1/2 justify-between" style={{ left: L, right: R }}>
          {Array.from({ length: 9 }, (_, i) => <span key={i} className="h-2 w-px rounded-full bg-[var(--sl-tick)]" />)}
        </div>
        <div className="thumb pointer-events-none absolute top-1/2 h-6 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--sl-thumb)]" style={{ left: pos }} />
        <span ref={lab} className="pointer-events-none absolute inset-y-0 left-3.5 z-[1] flex items-center gap-1.5 whitespace-nowrap text-[13px] font-medium text-ink-2">
          {label}
          {tip && <span className="pointer-events-auto"><Tip title={label}>{tip}</Tip></span>}
        </span>
        <input type="range" className="pill-range" style={{ left: L - 10, width: `calc(100% - ${L + R - 20}px)` }} min={min} max={max} step={step} value={value} aria-label={label}
          onChange={(e) => onChange(Number(e.target.value))} />
        {draft !== null ? (
          <input autoFocus className="absolute right-2 top-1/2 z-10 w-16 -translate-y-1/2 rounded-md bg-panel px-1.5 py-0.5 text-right font-mono text-[13px] font-bold text-ink outline-none ring-2 ring-accent/50"
            value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
            onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setDraft(null); }} />
        ) : (
          <span ref={val} className="absolute inset-y-0 right-3.5 z-[1] flex cursor-text items-center gap-0.5 whitespace-nowrap font-mono text-[13px] font-bold tabular-nums text-ink"
            onClick={() => !format && setDraft(value.toFixed(dec))} title={format ? undefined : "Click to type a value"}>
            {shown}{unit && !format && <span className="ml-0.5 font-sans text-[10.5px] font-medium text-muted">{unit}</span>}
          </span>
        )}
      </div>
      <button type="button" title={`Reset to ${base}`} onClick={() => onChange(base)}
        className={cx("grid size-7 shrink-0 place-items-center rounded-lg transition", dirty ? "text-muted hover:bg-sunk hover:text-ink" : "pointer-events-none text-line-2")}>
        <RotateCcw className="size-3.5" />
      </button>
    </div>
  );
}

export function Toggle({ label, checked, onChange, tip, icon }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; tip?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex w-full items-center justify-between gap-3">
      <span className="flex items-center gap-2">{icon}<Label tip={tip}>{label}</Label></span>
      <button type="button" role="switch" aria-label={typeof label === "string" ? label : undefined} aria-checked={checked} onClick={() => onChange(!checked)}
        className={cx("relative h-[22px] w-10 shrink-0 rounded-full transition-colors", checked ? "bg-accent" : "bg-line-2")}>
        <span className={cx("absolute top-[3px] size-4 rounded-full bg-white shadow transition-all", checked ? "left-[21px]" : "left-[3px]")} />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, size = "md" }: {
  value: T; options: { id: T; label: ReactNode; icon?: ReactNode }[]; onChange: (v: T) => void; size?: "sm" | "md";
}) {
  return (
    <div className="flex rounded-xl bg-sunk p-1">
      {options.map((o) => (
        <button
          key={o.id} type="button" onClick={() => onChange(o.id)}
          className={cx(
            "flex flex-1 items-center justify-center gap-1.5 rounded-lg font-semibold transition-all",
            size === "sm" ? "px-2 py-1 text-xs" : "px-3 py-1.5 text-[13px]",
            value === o.id ? "bg-panel text-ink shadow-soft" : "text-muted hover:text-ink",
          )}
        >
          {o.icon}{o.label}
        </button>
      ))}
    </div>
  );
}

export function Tile({ active, onClick, children, label, className }: { active?: boolean; onClick?: () => void; children: ReactNode; label?: ReactNode; className?: string }) {
  return (
    <button
      type="button" onClick={onClick}
      className={cx(
        "group flex flex-col items-center gap-1.5 rounded-xl border-[1.5px] p-2 text-[11px] font-semibold transition-all",
        active ? "border-accent bg-accent-soft text-ink" : "border-line bg-panel text-ink-2 hover:-translate-y-0.5 hover:border-line-2",
        className,
      )}
    >
      {children}
      {label && <span className="leading-none">{label}</span>}
    </button>
  );
}

export const PaletteContext = createContext(pickerPalette([], null));

type ColorProps = { value: string; onChange: (v: string) => void };

// Pick whichever of black and white has higher contrast against the swatch.
function swatchInk(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  });
  return .2126 * r + .7152 * g + .0722 * b > .179 ? "#000" : "#fff";
}

/** Shared by every dropdown and the inline piece editor. */
export function ColorOptions({ value, onChange, mixed, commitOnRelease }: ColorProps & { mixed?: boolean; commitOnRelease?: boolean }) {
  const { filaments, more, names } = useContext(PaletteContext);
  const native = useRef<HTMLInputElement>(null);
  // Native colour pickers can send many intermediate values while dragging.
  // Wait for the final choice before replacing or merging an entire filament.
  useEffect(() => {
    const input = native.current;
    if (!input || !commitOnRelease) return;
    const commit = () => onChange(input.value);
    input.addEventListener("change", commit);
    return () => input.removeEventListener("change", commit);
  }, [commitOnRelease, onChange]);
  const swatch = (color: string, number?: number) => {
    const selected = !mixed && value.toLowerCase() === color;
    const title = number ? `${names ? names[number - 1] || "My filament" : `Filament ${number}`} · ${color}` : color;
    return (
      <button key={color} type="button" title={title} aria-label={title} aria-pressed={selected}
        onClick={() => onChange(color)} style={{ backgroundColor: color, color: swatchInk(color) }}
        className={cx("grid aspect-square place-items-center rounded-lg border border-black/10 text-xs font-bold transition hover:scale-105 dark:border-white/15",
          selected && "ring-2 ring-accent ring-offset-1 ring-offset-panel")}>
        {(!names && number) || (selected && <Check className="size-3.5" />)}
      </button>
    );
  };
  return (
    <div className="space-y-3">
      {filaments.length > 0 && (
        <div role="group" aria-label={names ? "My filaments" : "Filaments in use"}>
          <div className="mb-2 text-xs font-semibold text-ink-2">{names ? "My filaments" : "Filaments in use"}</div>
          <div className="grid grid-cols-7 gap-1.5">{filaments.map((c, i) => swatch(c, i + 1))}</div>
        </div>
      )}
      {more.length > 0 && (
        <div role="group" aria-label={names ? "Shades from my filaments" : "More colours"}>
          <div className="mb-2 text-xs font-semibold text-ink-2">{names ? "Shades from my filaments" : "More colours"}</div>
          <div className="grid grid-cols-7 gap-1.5">{more.map(c => swatch(c))}</div>
        </div>
      )}
      <div className="flex gap-2">
        <label className="relative flex cursor-pointer items-center gap-1.5 overflow-hidden rounded-lg border border-line-2 px-2.5 text-xs font-semibold text-ink-2 hover:bg-sunk">
          <Pipette className="size-3.5" /> Custom
          <input ref={native} aria-label="Custom colour" type="color"
            value={commitOnRelease ? undefined : value} defaultValue={commitOnRelease ? value : undefined}
            onChange={commitOnRelease ? undefined : e => onChange(e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </label>
        <input aria-label="Hex colour" title="Press Enter to apply" placeholder={mixed ? "Mixed" : "#RRGGBB"}
          className="min-w-0 flex-1 rounded-lg bg-sunk px-2.5 py-1.5 font-mono text-xs uppercase text-ink outline-none focus:ring-2 focus:ring-accent/40"
          defaultValue={mixed ? "" : value} key={mixed ? "mixed" : value}
          onKeyDown={e => {
            if (e.key !== "Enter") return;
            const hex = e.currentTarget.value.trim().replace(/^#/, "");
            if (/^[0-9a-f]{6}$/i.test(hex)) onChange("#" + hex.toLowerCase());
          }} />
      </div>
      {names && <p className="text-[11px] text-muted">Any other colour prints as the closest one you have.</p>}
    </div>
  );
}

export function ColorPick({ label, value, onChange, compact, spool, disabled }: ColorProps & {
  label?: string; compact?: boolean; spool?: number; disabled?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  // Keep the palette in the top layer so even a narrow or scrolled panel can show every colour.
  useLayoutEffect(() => {
    const menu = pop.current, button = trigger.current;
    if (!open || !menu || !button) return;
    const position = () => {
      const rect = button.getBoundingClientRect();
      const below = rect.bottom + 6;
      const above = rect.top - menu.offsetHeight - 6;
      const top = below + menu.offsetHeight > window.innerHeight - 8 && above >= 8 ? above : below;
      menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - menu.offsetWidth - 8)) + "px";
      menu.style.top = Math.max(8, Math.min(top, window.innerHeight - menu.offsetHeight - 8)) + "px";
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(menu);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [open]);
  const spoolLabel = `Change filament ${spool} · ${value} everywhere`;
  return (
    <div>
      {spool ? (
        <button type="button" ref={trigger} popoverTarget={id} title={spoolLabel} aria-label={spoolLabel} disabled={disabled}
          className="group flex w-full cursor-pointer flex-col items-center gap-1 rounded-lg text-[10.5px] font-semibold tabular-nums text-muted hover:text-accent disabled:cursor-wait">
          <span className="spool transition group-hover:scale-105 group-hover:ring-2 group-hover:ring-accent" style={{ "--c": value } as React.CSSProperties} />
          {spool}
        </button>
      ) : (
        <button type="button" ref={trigger} popoverTarget={id} aria-label={compact ? `Change colour ${value}` : undefined}
          className={cx("flex w-full items-center gap-3 rounded-xl border border-line bg-panel text-left transition hover:border-line-2", compact ? "p-1" : "px-2.5 py-2")}>
          <span className="size-7 shrink-0 rounded-lg border border-black/10 shadow-inner" style={{ background: value }} />
          {!compact && (
            <>
              <span className="flex-1">
                {label && <span className="block text-[13px] font-semibold text-ink-2">{label}</span>}
                <span className="block font-mono text-[11px] uppercase text-muted">{value}</span>
              </span>
              <ChevronDown className="size-4 text-muted" />
            </>
          )}
        </button>
      )}
      <div id={id} ref={pop} popover="auto" onToggle={e => setOpen(e.newState === "open")}
        className="scroll-thin fixed inset-auto m-0 max-h-[calc(100dvh-16px)] w-72 max-w-[calc(100vw-16px)] overflow-y-auto rounded-2xl border border-line bg-panel p-3 text-ink shadow-soft">
        {open && (spool ? (
          <>
            <div className="mb-3 border-b border-line pb-2">
              <div className="text-[13px] font-bold">Change filament {spool}</div>
              <p className="text-xs text-ink-2">Replaces {value.toUpperCase()} on every matching part.</p>
            </div>
            <ColorOptions value={value} commitOnRelease onChange={color => {
              pop.current?.hidePopover();
              onChange(color);
            }} />
          </>
        ) : <ColorOptions value={value} onChange={onChange} />)}
      </div>
    </div>
  );
}

export function Btn({ children, onClick, variant = "soft", className, title, disabled }: {
  children: ReactNode; onClick?: () => void; variant?: "soft" | "primary" | "ghost" | "outline" | "grape"; className?: string; title?: string; disabled?: boolean;
}) {
  return (
    <button
      type="button" onClick={onClick} title={title} disabled={disabled}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-all active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40",
        variant === "primary" && "bg-accent text-white shadow-[0_6px_16px_-8px_color-mix(in_srgb,var(--accent)_90%,transparent)] hover:brightness-105",
        variant === "grape" && "bg-grape text-white hover:brightness-110",
        variant === "soft" && "bg-sunk text-ink hover:bg-line",
        variant === "ghost" && "text-ink-2 hover:bg-sunk",
        variant === "outline" && "border border-line bg-panel text-ink hover:border-line-2",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" | "fun" }) {
  return (
    <div className={cx("rounded-xl px-3 py-2.5 text-xs leading-relaxed",
      tone === "warn" && "bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200",
      tone === "info" && "bg-sunk text-ink-2",
      tone === "fun" && "bg-grape-soft text-ink")}>
      {children}
    </div>
  );
}
