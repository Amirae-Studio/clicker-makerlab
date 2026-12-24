"use client";
import { useEffect, useRef, useState } from "react";
import { MousePointerClick, X } from "lucide-react";
import { clickSound, switches, type SwitchName } from "@/lib/clickSound";
import { MIN_PRESS_MS, type Press } from "@/lib/press";
import { cx } from "./ui";

type Input = number | " " | "Enter";
export type ActivePress = Press & { input: Input; name: SwitchName };
const names = Object.keys(switches) as SwitchName[];

export function PlayControls({ pressRef, onExit, initialName = "Blue", onName }: {
  initialName?: SwitchName;
  onName?: (name: SwitchName) => void;
  pressRef: React.RefObject<ActivePress | null>;
  onExit?: () => void;
}) {
  const [name, setName] = useState<SwitchName>(initialName);
  const [clicks, setClicks] = useState(0);
  const surface = useRef<HTMLButtonElement>(null);

  function down(input: Input) {
    if (pressRef.current?.upAt === Infinity) return;
    pressRef.current = { input, name, downAt: performance.now(), upAt: Infinity };
    clickSound(name, "down");
    setClicks(n => n + 1);
  }

  function up(input?: Input) {
    const active = pressRef.current;
    if (!active || active.upAt !== Infinity || (input !== undefined && input !== active.input)) return;
    const now = performance.now();
    active.upAt = Math.max(now, active.downAt + MIN_PRESS_MS);
    clickSound(active.name, "up", active.upAt - now);
  }

  useEffect(() => {
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") onExit?.(); };
    const reset = () => { pressRef.current = null; };
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", reset);
      reset();
    };
  }, [onExit, pressRef]);

  return (
    <>
      <button ref={surface} type="button" autoFocus aria-label="Press your clicker" aria-keyshortcuts="Space Enter"
        className="absolute inset-0 touch-none select-none cursor-pointer focus-visible:outline-offset-[-3px]"
        onPointerDown={e => {
          if (e.button !== 0 || !e.isPrimary) return;
          e.currentTarget.focus({ preventScroll: true });
          e.currentTarget.setPointerCapture(e.pointerId);
          down(e.pointerId);
        }}
        onPointerUp={e => up(e.pointerId)}
        onPointerCancel={e => up(e.pointerId)}
        onLostPointerCapture={e => up(e.pointerId)}
        onKeyDown={e => {
          if (e.key !== " " && e.key !== "Enter") return;
          e.preventDefault();
          if (!e.repeat) down(e.key);
        }}
        onKeyUp={e => { if (e.key === " " || e.key === "Enter") up(e.key); }}
        onBlur={() => up()}
        onClick={e => { if (e.detail === 0) { down("Enter"); up("Enter"); } }}>
        <span className="pointer-events-none absolute inset-x-0 bottom-[82px] sm:bottom-auto sm:top-5 flex justify-center">
          {clicks === 0 ? (
            <span className="play-hint flex items-center gap-2 rounded-full bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-soft">
              <MousePointerClick className="size-4" /> Click or tap to press
            </span>
          ) : (
            <span className="rounded-full border border-line bg-panel/95 px-4 py-2 text-sm font-semibold tabular-nums text-ink shadow-soft">
              {clicks} {clicks === 1 ? "click" : "clicks"}
            </span>
          )}
        </span>
      </button>
      <button type="button" onClick={onExit} title="Stop playing (Esc)"
        className="absolute right-3 top-3 flex items-center gap-2 rounded-xl border border-line bg-panel px-3 py-2.5 text-xs font-semibold text-ink shadow-soft hover:bg-sunk">
        <X className="size-4" /> Stop playing
      </button>
      <div className="absolute inset-x-2 bottom-3 flex flex-col items-center gap-2 pointer-events-none">
        <div role="group" aria-label="MX switch sound" className="pointer-events-auto flex w-full max-w-md rounded-2xl border border-line bg-panel/95 p-1 shadow-soft backdrop-blur">
          {names.map(key => (
            <button key={key} type="button" aria-label={`MX ${key} · ${switches[key].type}`} aria-pressed={name === key}
              onClick={() => { setName(key); onName?.(key); surface.current?.focus({ preventScroll: true }); }}
              className={cx("flex flex-1 flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] font-semibold transition sm:text-xs",
                name === key ? "bg-accent-soft text-ink ring-1 ring-accent/50" : "text-ink-2 hover:bg-sunk")}>
              <span className="size-3.5 rounded-full border border-black/20 shadow-sm" style={{ background: switches[key].color }} />
              {key}
            </button>
          ))}
        </div>
        <div className="hidden rounded-full bg-panel/95 px-3 py-1 text-[11px] font-medium text-ink-2 sm:block">
          MX {name} · {switches[name].type} &nbsp; · &nbsp; Hold to keep it down · Space to press · Esc to stop
        </div>
      </div>
    </>
  );
}
