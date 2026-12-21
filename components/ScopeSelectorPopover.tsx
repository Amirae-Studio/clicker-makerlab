"use client";
import { Check, Layers, Box, Globe } from "lucide-react";
import type { ApplyScope } from "@/lib/types";
import type { MatchCounts } from "@/lib/matching";
import { cx } from "./ui";

export interface ScopeSelectorPopoverProps {
  selectedScope: ApplyScope;
  onSelectScope: (scope: ApplyScope) => void;
  counts: MatchCounts;
  onApply: () => void;
  onCancel: () => void;
  elementLabel?: string;
  className?: string;
}

const SCOPE_OPTIONS: {
  id: ApplyScope;
  title: string;
  description: string;
  icon: typeof Box;
  countKey: keyof MatchCounts;
}[] = [
  {
    id: "element",
    title: "This element only",
    description: "Only update the selected element",
    icon: Box,
    countKey: "element",
  },
  {
    id: "model",
    title: "Matching elements in this model",
    description: "Update all similar elements in the current model",
    icon: Layers,
    countKey: "model",
  },
  {
    id: "all-models",
    title: "Matching elements across all models",
    description: "Update all similar elements across every model",
    icon: Globe,
    countKey: "allModels",
  },
];

export default function ScopeSelectorPopover({
  selectedScope,
  onSelectScope,
  counts,
  onApply,
  onCancel,
  elementLabel,
  className,
}: ScopeSelectorPopoverProps) {
  return (
    <div
      role="dialog"
      aria-label="Apply changes to"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className={cx(
        "pop-in w-[296px] rounded-xl border border-line bg-panel p-3 text-ink shadow-soft",
        className,
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-bold text-ink">Apply changes to</span>
        {elementLabel && (
          <span className="max-w-[130px] truncate rounded-md bg-sunk px-1.5 py-0.5 text-[10.5px] font-medium text-ink-2">
            {elementLabel}
          </span>
        )}
      </div>

      <div className="space-y-1.5" role="radiogroup" aria-label="Change scope">
        {SCOPE_OPTIONS.map((opt) => {
          const count = counts[opt.countKey];
          const active = selectedScope === opt.id;
          const Icon = opt.icon;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onSelectScope(opt.id)}
              className={cx(
                "flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition",
                active
                  ? "border-accent bg-accent-soft/80 text-ink"
                  : "border-line bg-panel-2/60 text-ink-2 hover:border-line-2 hover:bg-sunk/70 hover:text-ink",
              )}
            >
              <span
                className={cx(
                  "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border transition",
                  active
                    ? "border-accent bg-accent text-white"
                    : "border-line-2 bg-panel text-transparent",
                )}
              >
                <Check className="size-2.5 stroke-[3]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[12px] font-semibold leading-tight text-ink">
                  <Icon className="size-3.5 shrink-0 text-muted" />
                  <span className="truncate">{opt.title}</span>
                </span>
                <span className="mt-0.5 block text-[10.5px] leading-snug text-muted">
                  {opt.description}
                </span>
              </span>
              <span
                className={cx(
                  "shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10.5px] font-bold tabular-nums",
                  active ? "bg-accent text-white" : "bg-sunk text-ink-2",
                )}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-end gap-1.5 border-t border-line pt-2.5">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg bg-sunk px-2.5 py-1.5 text-[11.5px] font-semibold text-ink-2 transition hover:bg-line hover:text-ink"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onApply}
          className="rounded-lg bg-accent px-3 py-1.5 text-[11.5px] font-bold text-white shadow-sm transition hover:brightness-110 active:scale-[0.98]"
        >
          Apply
        </button>
      </div>
    </div>
  );
}
