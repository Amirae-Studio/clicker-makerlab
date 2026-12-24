"use client";
import { useEffect, useRef } from "react";
import { CircleCheck, Download, Loader2, TriangleAlert, Wrench } from "lucide-react";
import type { FitIssue } from "@/lib/fitCheck";
import { Btn } from "./ui";

export type Format = "3MF" | "STL";
export type ExportState = { format: Format } & (
  | { phase: "checking" | "fixing" | "packing" }
  | { phase: "blocked" | "unresolved"; issues: FitIssue[] }
  | { phase: "fixed"; changes: string[] }
  | { phase: "error"; message: string }
);

const titles = {
  checking: "Checking the fit…", fixing: "Optimizing the fit…", packing: "Preparing your download…",
  blocked: "The switch doesn’t fit", fixed: "Fit check passed",
  unresolved: "The model still needs work", error: "Export stopped",
};

export function FitDialog({ state, ready, close, run }: {
  state: ExportState; ready: boolean; close: () => void; run: (format: Format, optimize?: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  const { phase, format } = state;
  const busy = phase === "checking" || phase === "fixing" || phase === "packing";
  return (
    <dialog ref={ref} aria-labelledby="fit-title" onCancel={e => { e.preventDefault(); close(); }}
      className="m-auto w-[min(430px,92vw)] rounded-2xl border border-line bg-panel p-5 text-ink shadow-soft backdrop:bg-black/40">
      <div aria-live="polite">
        <div className="flex items-center gap-3">
          {busy ? <Loader2 className="size-6 animate-spin text-accent" /> : phase === "fixed"
            ? <CircleCheck className="size-6 text-emerald-600" /> : <TriangleAlert className="size-6 text-amber-600" />}
          <h2 id="fit-title" className="font-display text-xl font-semibold">{titles[phase]}</h2>
        </div>
        <div className="mt-3 space-y-3 text-[13px] leading-relaxed text-ink-2">
          {(phase === "checking" || phase === "fixing") && <p>Testing the printed parts against the Cherry MX switch through a full 4 mm press.</p>}
          {"issues" in state && <>
            <p>{format} export is blocked. The Cherry MX fit check found these problems during assembly or the 4 mm press.</p>
            <ul className="list-disc space-y-2 rounded-xl bg-sunk py-3 pl-7 pr-3">
              {state.issues.map(({ message, at }, i) => <li key={i}>{message}
                {at !== undefined && <strong className="block text-xs text-ink">{at <= 0 ? "Overlaps at rest" : `First contact at ${at.toFixed(2)} mm`}</strong>}
              </li>)}
            </ul>
            <p>{phase === "blocked" ? "Optimize can trim internal walls, reshape the socket or adjust dimensions. You can review the changes before downloading."
              : "No changes were applied. Try moving the switch, increasing the size or adjusting the inner wall in Fit."}</p>
          </>}
          {state.phase === "fixed" && <>
            <p>The repaired model cleared the simulated 4 mm press.</p>
            <ul className="list-disc space-y-1 rounded-xl bg-sunk py-3 pl-7 pr-3">
              {state.changes.map(c => <li key={c}>{c}</li>)}
            </ul>
            <p>Changes are applied to your design. Use Undo to revert them. Actual fit depends on your switch and print tolerances.</p>
          </>}
          {state.phase === "error" && <p>{state.message}</p>}
        </div>
      </div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Btn onClick={close}>{busy ? "Cancel" : phase === "fixed" ? "Review model" : "Back to editor"}</Btn>
        {phase === "blocked" && <Btn variant="primary" disabled={!ready} onClick={() => run(format, true)}><Wrench className="size-4" />Optimize &amp; fix</Btn>}
        {phase === "fixed" && <Btn variant="primary" disabled={!ready} onClick={() => run(format)}><Download className="size-4" />Export {format}</Btn>}
      </div>
    </dialog>
  );
}
