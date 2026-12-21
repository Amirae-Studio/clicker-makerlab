"use client";
import { useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUpDown,
  Check,
  EyeOff,
  Layers,
  Link2,
  Maximize2,
  MoreHorizontal,
  Pipette,
  RotateCcw,
  Sparkles,
  Unlink2,
  X,
} from "lucide-react";
import type {
  ApplyScope,
  ElementOverride,
  MaterialProps,
  SelectedElement,
} from "@/lib/types";
import type { MatchCounts, PropertyPatch } from "@/lib/matching";
import { SWATCHES } from "@/lib/types";
import ScopeSelectorPopover from "./ScopeSelectorPopover";
import { cx } from "./ui";

export interface ContextualToolbarProps {
  target: SelectedElement;
  anchor: { x: number; y: number };
  viewportSize: { w: number; h: number };
  isHover: boolean;
  override?: ElementOverride;
  recentColors: string[];
  paletteColors: string[];
  matchCounts: MatchCounts;
  activeScope: ApplyScope;
  onChangeScope: (s: ApplyScope) => void;
  onPreviewProperty: (patch: PropertyPatch) => void;
  onCommitProperty: (patch: PropertyPatch, scope: ApplyScope) => void;
  onCancelProperty: () => void;
  onMoreAction?: (action: "hide" | "reset") => void;
  onPointerEnterToolbar?: () => void;
  onPointerLeaveToolbar?: () => void;
}

type ToolTab = "color" | "size" | "material" | "lift" | "more";
type FinishId = NonNullable<MaterialProps["finish"]>;

const FINISH_PRESETS: Record<FinishId, { label: string; props: MaterialProps }> = {
  matte: { label: "Matte", props: { finish: "matte", roughness: 0.85, metalness: 0.0, clearcoat: 0.05 } },
  satin: { label: "Satin", props: { finish: "satin", roughness: 0.45, metalness: 0.05, clearcoat: 0.2 } },
  glossy: { label: "Glossy", props: { finish: "glossy", roughness: 0.15, metalness: 0.0, clearcoat: 0.85 } },
  metallic: { label: "Metallic", props: { finish: "metallic", roughness: 0.25, metalness: 0.85, clearcoat: 0.3 } },
};

function mergePatch(base: PropertyPatch | null, next: PropertyPatch): PropertyPatch {
  if (next.reset) return { reset: true };
  if (!base || base.reset) return { ...next };
  const merged: PropertyPatch = { ...base, ...next };
  if (base.material || next.material) {
    merged.material = { ...(base.material ?? {}), ...(next.material ?? {}) };
  }
  if (base.rotation || next.rotation) {
    merged.rotation = { ...(base.rotation ?? {}), ...(next.rotation ?? {}) };
  }
  if (base.position || next.position) {
    merged.position = { ...(base.position ?? {}), ...(next.position ?? {}) };
  }
  if (base.transform || next.transform) {
    merged.transform = { ...(base.transform ?? {}), ...(next.transform ?? {}) };
  }
  if (typeof base.scale === "object" && typeof next.scale === "object") {
    merged.scale = { ...base.scale, ...next.scale };
  }
  return merged;
}

function NumInput({
  label,
  value,
  step = 0.5,
  min,
  max,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const dec = step < 0.1 ? 2 : step < 1 ? 1 : 0;
  const shown = draft ?? value.toFixed(dec);
  const commit = (raw: string) => {
    const n = parseFloat(raw);
    if (!Number.isNaN(n)) {
      const clamped = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
      onChange(clamped);
    }
    setDraft(null);
  };
  return (
    <label className="flex items-center gap-1 rounded-lg border border-line bg-sunk/80 px-1.5 py-1 focus-within:border-accent">
      <span className="text-[10px] font-bold uppercase text-muted">{label}</span>
      <input
        type="number"
        step={step}
        min={min}
        max={max}
        value={shown}
        onPointerDown={(e) => e.stopPropagation()}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit((e.target as HTMLInputElement).value);
          if (e.key === "Escape") setDraft(null);
        }}
        className="w-12 bg-transparent text-right font-mono text-[11px] font-semibold tabular-nums text-ink outline-none"
      />
      {unit && <span className="text-[9.5px] text-muted">{unit}</span>}
    </label>
  );
}

export default function ContextualToolbar({
  target,
  anchor,
  viewportSize,
  isHover,
  override,
  recentColors,
  paletteColors,
  matchCounts,
  activeScope,
  onChangeScope,
  onPreviewProperty,
  onCommitProperty,
  onCancelProperty,
  onMoreAction,
  onPointerEnterToolbar,
  onPointerLeaveToolbar,
}: ContextualToolbarProps) {
  const [openTab, setOpenTab] = useState<ToolTab | null>(null);
  const [proportional, setProportional] = useState(true);
  const [pendingPatch, setPendingPatch] = useState<PropertyPatch | null>(null);
  const [showScopePopover, setShowScopePopover] = useState(false);
  const [scopeChosenForEdit, setScopeChosenForEdit] = useState(false);
  const [hexDraft, setHexDraft] = useState<string | null>(null);
  const [prevTargetId, setPrevTargetId] = useState(target.id);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [boxSize, setBoxSize] = useState({ w: 360, h: 46 });

  if (prevTargetId !== target.id) {
    setPrevTargetId(target.id);
    setOpenTab(null);
    setPendingPatch(null);
    setShowScopePopover(false);
    setScopeChosenForEdit(false);
    setHexDraft(null);
  }

  const hasMultiMatch = matchCounts.model > 1 || matchCounts.allModels > 1;
  const currentColor = override?.color ?? target.color ?? "#f472b6";
  const currentMat = override?.material ?? target.material ?? {};
  const tr = override?.transform ?? {};
  const uniformScale = tr.scale ?? 1;
  const sx = tr.scaleX ?? uniformScale;
  const sy = tr.scaleY ?? uniformScale;
  const sz = tr.scaleZ ?? uniformScale;
  const lift = override?.lift ?? 0;

  useLayoutEffect(() => {
    const el = toolbarRef.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (Math.abs(w - boxSize.w) > 2 || Math.abs(h - boxSize.h) > 2) {
      setBoxSize({ w, h });
    }
  }, [boxSize.w, boxSize.h, openTab, hasMultiMatch, pendingPatch]);

  const emitEdit = (patch: PropertyPatch, discrete = false) => {
    if (hasMultiMatch) {
      const next = mergePatch(pendingPatch, patch);
      setPendingPatch(next);
      onPreviewProperty(next);
      if (!scopeChosenForEdit) {
        setShowScopePopover(true);
      }
      return;
    }
    if (discrete) {
      onCommitProperty(patch, "element");
      setPendingPatch(null);
    } else {
      const next = mergePatch(pendingPatch, patch);
      setPendingPatch(next);
      onPreviewProperty(next);
    }
  };

  const commitSingleDrag = () => {
    if (!hasMultiMatch && pendingPatch) {
      onCommitProperty(pendingPatch, "element");
      setPendingPatch(null);
    }
  };

  const handleApplyScope = () => {
    if (pendingPatch) {
      onCommitProperty(pendingPatch, activeScope);
    }
    setPendingPatch(null);
    setShowScopePopover(false);
    setScopeChosenForEdit(true);
  };

  const handleCancelScope = () => {
    onCancelProperty();
    setPendingPatch(null);
    setShowScopePopover(false);
    setScopeChosenForEdit(false);
  };

  const handleMore = (action: "hide" | "reset") => {
    if (onMoreAction) {
      onMoreAction(action);
      setOpenTab(null);
      return;
    }
    const patch: PropertyPatch = action === "hide" ? { hide: true } : { reset: true };
    if (hasMultiMatch) {
      const next = mergePatch(pendingPatch, patch);
      setPendingPatch(next);
      onPreviewProperty(next);
      setShowScopePopover(true);
    } else {
      onCommitProperty(patch, "element");
      setOpenTab(null);
    }
  };

  // Intelligent positioning within viewportSize without covering the selected object
  const pad = 12;
  const clearance = 44;
  const preferAbove = anchor.y - clearance - boxSize.h >= pad;
  const top = preferAbove
    ? Math.max(pad, anchor.y - clearance - boxSize.h)
    : Math.min(viewportSize.h - boxSize.h - pad, anchor.y + clearance);
  const left = Math.max(
    pad,
    Math.min(viewportSize.w - boxSize.w - pad, anchor.x - boxSize.w / 2),
  );
  const openBelow = top < viewportSize.h * 0.55;

  const swatches = Array.from(
    new Set([
      ...recentColors,
      ...paletteColors,
      ...SWATCHES.slice(0, 12),
    ].map((c) => c.toLowerCase())),
  ).slice(0, 14);

  const dims = target.bounds
    ? {
        w: (target.bounds.max[0] - target.bounds.min[0]) * sx,
        d: (target.bounds.max[1] - target.bounds.min[1]) * sy,
        h: (target.bounds.max[2] - target.bounds.min[2]) * sz,
      }
    : null;

  const scopeBadgeText =
    activeScope === "all-models"
      ? `All (${matchCounts.allModels})`
      : activeScope === "model"
        ? `Model (${matchCounts.model})`
        : "1";

  return (
    <div
      ref={toolbarRef}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onPointerEnter={onPointerEnterToolbar}
      onPointerLeave={onPointerLeaveToolbar}
      style={{ left, top }}
      className={cx(
        "pointer-events-auto fixed z-30 flex flex-col items-center transition-opacity duration-150",
        isHover && !openTab && !pendingPatch ? "opacity-90 hover:opacity-100" : "opacity-100",
      )}
    >
      {/* Main floating pill */}
      <div className="pop-in flex items-center gap-1 rounded-xl border border-line bg-panel/95 px-2 py-1.5 text-ink shadow-soft backdrop-blur-md">
        {/* Element badge */}
        <span
          title={`${target.label} (${target.semanticType})`}
          className="max-w-[110px] truncate rounded-lg bg-sunk px-2 py-1 text-[11px] font-bold text-ink-2"
        >
          {target.label}
        </span>

        <span className="mx-0.5 h-4 w-px bg-line" />

        {/* Color */}
        <button
          type="button"
          title="Color (preserves material)"
          onClick={() => setOpenTab(openTab === "color" ? null : "color")}
          className={cx(
            "flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11.5px] font-semibold transition",
            openTab === "color" ? "bg-accent-soft text-accent" : "text-ink-2 hover:bg-sunk hover:text-ink",
          )}
        >
          <span
            className="size-3.5 rounded-full border border-black/20 shadow-inner"
            style={{ background: currentColor }}
          />
          <span>Color</span>
        </button>

        {/* Size */}
        <button
          type="button"
          title="Size & Scale"
          onClick={() => setOpenTab(openTab === "size" ? null : "size")}
          className={cx(
            "flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold transition",
            openTab === "size" ? "bg-accent-soft text-accent" : "text-ink-2 hover:bg-sunk hover:text-ink",
          )}
        >
          <Maximize2 className="size-3.5" />
          <span>Size</span>
        </button>

        {/* Material */}
        <button
          type="button"
          title="Material finish & surface"
          onClick={() => setOpenTab(openTab === "material" ? null : "material")}
          className={cx(
            "flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold transition",
            openTab === "material" ? "bg-accent-soft text-accent" : "text-ink-2 hover:bg-sunk hover:text-ink",
          )}
        >
          <Sparkles className="size-3.5" />
          <span>Material</span>
        </button>

        {/* Lift */}
        <button
          type="button"
          title="Lift / Height (mm)"
          onClick={() => setOpenTab(openTab === "lift" ? null : "lift")}
          className={cx(
            "flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold transition",
            openTab === "lift" ? "bg-accent-soft text-accent" : "text-ink-2 hover:bg-sunk hover:text-ink",
          )}
        >
          <ArrowUpDown className="size-3.5" />
          <span>Lift</span>
        </button>

        {/* More */}
        <button
          type="button"
          title="More options (Clearcoat, Opacity, Reset, Hide)"
          onClick={() => setOpenTab(openTab === "more" ? null : "more")}
          className={cx(
            "grid size-7 place-items-center rounded-lg transition",
            openTab === "more" ? "bg-accent-soft text-accent" : "text-ink-2 hover:bg-sunk hover:text-ink",
          )}
        >
          <MoreHorizontal className="size-4" />
        </button>

        {/* Scope switcher & Apply/Cancel when multi-match */}
        {hasMultiMatch && (
          <>
            <span className="mx-0.5 h-4 w-px bg-line" />
            <button
              type="button"
              title="Change apply scope"
              onClick={() => setShowScopePopover((v) => !v)}
              className={cx(
                "flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold transition",
                showScopePopover
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-line bg-sunk text-ink-2 hover:border-line-2 hover:text-ink",
              )}
            >
              <Layers className="size-3" />
              <span>{scopeBadgeText}</span>
            </button>
          </>
        )}

        {pendingPatch && (
          <div className="ml-1 flex items-center gap-1">
            <button
              type="button"
              title="Cancel changes"
              onClick={handleCancelScope}
              className="grid size-6 place-items-center rounded-md bg-sunk text-ink-2 transition hover:bg-line hover:text-ink"
            >
              <X className="size-3.5" />
            </button>
            <button
              type="button"
              title="Apply changes"
              onClick={handleApplyScope}
              className="flex h-6 items-center gap-1 rounded-md bg-accent px-2 text-[11px] font-bold text-white transition hover:brightness-110"
            >
              <Check className="size-3" />
              <span>Apply</span>
            </button>
          </div>
        )}
      </div>

      {/* Sub-popover for active tool tab */}
      {openTab && (
        <div
          className={cx(
            "pop-in absolute z-40 w-[288px] rounded-xl border border-line bg-panel p-3 text-ink shadow-soft",
            openBelow ? "top-full mt-2" : "bottom-full mb-2",
          )}
        >
          {openTab === "color" && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11.5px] font-bold text-ink">
                <span>Color</span>
                <span className="font-mono text-[10.5px] uppercase text-muted">{currentColor}</span>
              </div>
              <div className="grid grid-cols-8 gap-1.5">
                {swatches.map((c) => {
                  const active = c.toLowerCase() === currentColor.toLowerCase();
                  return (
                    <button
                      key={c}
                      type="button"
                      title={c}
                      onClick={() => emitEdit({ color: c }, true)}
                      className={cx(
                        "relative aspect-square rounded-lg border transition hover:scale-110",
                        active ? "border-accent ring-2 ring-accent/50" : "border-black/15",
                      )}
                      style={{ background: c }}
                    >
                      {active && (
                        <Check className="absolute inset-0 m-auto size-3 text-white mix-blend-difference" />
                      )}
                    </button>
                  );
                })}
                <label
                  title="Custom color"
                  className="relative grid aspect-square cursor-pointer place-items-center rounded-lg border border-dashed border-line-2 text-muted hover:border-accent hover:text-ink"
                >
                  <Pipette className="size-3.5" />
                  <input
                    type="color"
                    value={currentColor}
                    onChange={(e) => emitEdit({ color: e.target.value }, false)}
                    onBlur={commitSingleDrag}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  />
                </label>
              </div>
              <input
                type="text"
                aria-label="Hex color"
                value={hexDraft ?? currentColor}
                onChange={(e) => setHexDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    const v = (hexDraft ?? "").trim();
                    if (/^#?[0-9a-f]{6}$/i.test(v)) {
                      emitEdit({ color: v.startsWith("#") ? v : `#${v}` }, true);
                    }
                    setHexDraft(null);
                  }
                }}
                onBlur={() => {
                  const v = (hexDraft ?? "").trim();
                  if (/^#?[0-9a-f]{6}$/i.test(v)) {
                    emitEdit({ color: v.startsWith("#") ? v : `#${v}` }, true);
                  }
                  setHexDraft(null);
                }}
                className="w-full rounded-lg border border-line bg-sunk px-2.5 py-1 font-mono text-[11.5px] uppercase text-ink outline-none focus:border-accent"
              />
            </div>
          )}

          {openTab === "size" && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-bold text-ink">Size &amp; Scale</span>
                <button
                  type="button"
                  title={proportional ? "Proportional scaling locked" : "Independent X/Y/Z scaling"}
                  onClick={() => setProportional((p) => !p)}
                  className={cx(
                    "flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10.5px] font-semibold transition",
                    proportional
                      ? "border-accent/50 bg-accent-soft text-accent"
                      : "border-line bg-sunk text-ink-2",
                  )}
                >
                  {proportional ? <Link2 className="size-3" /> : <Unlink2 className="size-3" />}
                  <span>{proportional ? "Uniform" : "Free"}</span>
                </button>
              </div>

              {proportional ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0.25}
                      max={2.5}
                      step={0.05}
                      value={uniformScale}
                      onChange={(e) => emitEdit({ scale: Number(e.target.value) }, false)}
                      onPointerUp={commitSingleDrag}
                      className="range flex-1"
                    />
                    <NumInput
                      label="×"
                      value={uniformScale}
                      step={0.05}
                      min={0.1}
                      max={5}
                      onChange={(v) => emitEdit({ scale: v }, true)}
                    />
                  </div>
                  {dims && (
                    <div className="flex justify-between rounded-lg bg-sunk/70 px-2 py-1 font-mono text-[10.5px] text-muted">
                      <span>W {dims.w.toFixed(1)}</span>
                      <span>D {dims.d.toFixed(1)}</span>
                      <span>H {dims.h.toFixed(1)} mm</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  <NumInput
                    label="X"
                    value={sx}
                    step={0.05}
                    min={0.1}
                    max={5}
                    onChange={(v) => emitEdit({ scale: { x: v, y: sy, z: sz } }, true)}
                  />
                  <NumInput
                    label="Y"
                    value={sy}
                    step={0.05}
                    min={0.1}
                    max={5}
                    onChange={(v) => emitEdit({ scale: { x: sx, y: v, z: sz } }, true)}
                  />
                  <NumInput
                    label="Z"
                    value={sz}
                    step={0.05}
                    min={0.1}
                    max={5}
                    onChange={(v) => emitEdit({ scale: { x: sx, y: sy, z: v } }, true)}
                  />
                </div>
              )}
            </div>
          )}

          {openTab === "material" && (
            <div className="space-y-3">
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-bold text-ink">
                  <Sparkles className="size-3.5 text-accent" />
                  <span>Material finish</span>
                </div>
                <div className="grid grid-cols-4 gap-1 rounded-lg bg-sunk p-1">
                  {(Object.keys(FINISH_PRESETS) as FinishId[]).map((fid) => {
                    const active = currentMat.finish === fid;
                    return (
                      <button
                        key={fid}
                        type="button"
                        onClick={() => emitEdit({ material: FINISH_PRESETS[fid].props }, true)}
                        className={cx(
                          "rounded-md py-1 text-[10.5px] font-semibold transition",
                          active ? "bg-panel text-ink shadow-sm" : "text-muted hover:text-ink",
                        )}
                      >
                        {FINISH_PRESETS[fid].label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-ink-2">
                  <span>Roughness</span>
                  <span className="font-mono">{(currentMat.roughness ?? 0.5).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={currentMat.roughness ?? 0.5}
                  onChange={(e) => emitEdit({ material: { roughness: Number(e.target.value) } }, false)}
                  onPointerUp={commitSingleDrag}
                  className="range"
                />
                <div className="flex items-center justify-between text-[11px] text-ink-2">
                  <span>Metalness</span>
                  <span className="font-mono">{(currentMat.metalness ?? 0).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={currentMat.metalness ?? 0}
                  onChange={(e) => emitEdit({ material: { metalness: Number(e.target.value) } }, false)}
                  onPointerUp={commitSingleDrag}
                  className="range"
                />
              </div>
            </div>
          )}

          {openTab === "lift" && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11.5px] font-bold text-ink">
                <span>Lift / Height</span>
                <span className="font-mono text-[10.5px] text-muted">{lift.toFixed(1)} mm</span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={-2}
                  max={5}
                  step={0.1}
                  value={lift}
                  onChange={(e) => emitEdit({ lift: Number(e.target.value) }, false)}
                  onPointerUp={commitSingleDrag}
                  className="range flex-1"
                />
                <NumInput
                  label="Z"
                  value={lift}
                  step={0.1}
                  min={-2}
                  max={5}
                  unit="mm"
                  onChange={(v) => emitEdit({ lift: v }, true)}
                />
              </div>
            </div>
          )}

          {openTab === "more" && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-ink-2">
                  <span>Clearcoat</span>
                  <span className="font-mono">{(currentMat.clearcoat ?? 0.15).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={currentMat.clearcoat ?? 0.15}
                  onChange={(e) => emitEdit({ material: { clearcoat: Number(e.target.value) } }, false)}
                  onPointerUp={commitSingleDrag}
                  className="range"
                />
                <div className="flex items-center justify-between text-[11px] text-ink-2">
                  <span>Opacity</span>
                  <span className="font-mono">{(currentMat.opacity ?? 1).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={currentMat.opacity ?? 1}
                  onChange={(e) => emitEdit({ material: { opacity: Number(e.target.value) } }, false)}
                  onPointerUp={commitSingleDrag}
                  className="range"
                />
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5">
                <button
                  type="button"
                  onClick={() => handleMore("reset")}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-sunk px-2.5 py-1.5 text-[11px] font-semibold text-ink-2 transition hover:bg-line hover:text-ink"
                >
                  <RotateCcw className="size-3.5" />
                  <span>Reset</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleMore("hide")}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-500/15 px-2.5 py-1.5 text-[11px] font-bold text-red-400 transition hover:bg-red-500/25"
                >
                  <EyeOff className="size-3.5" />
                  <span>Hide</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Scope Selector Popover */}
      {hasMultiMatch && showScopePopover && (
        <div
          className={cx(
            "absolute z-50",
            openBelow ? "top-full mt-2" : "bottom-full mb-2",
          )}
        >
          <ScopeSelectorPopover
            selectedScope={activeScope}
            onSelectScope={onChangeScope}
            counts={matchCounts}
            onApply={handleApplyScope}
            onCancel={handleCancelScope}
            elementLabel={target.label}
          />
        </div>
      )}
    </div>
  );
}
