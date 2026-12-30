"use client";
import { useCallback, useRef, useState } from "react";
import { uid, type Artwork, type Design } from "@/lib/types";
import type { Project } from "@/lib/starterKits";

type Content = Omit<Project, "v">;
/** `doc` is the clicker being edited, and the id it is saved under. Undoing past "open" returns to the earlier one. */
type Snapshot = Content & { doc: string };
const newDoc = () => uid() + uid();

/**
 * Design state with undo / redo. Rapid edits (slider drags) are folded
 * into one history step.
 */
export function useHistory(initial: Content) {
  const [h, setH] = useState(() => ({ cur: { ...initial, doc: newDoc() } as Snapshot, past: [] as Snapshot[], future: [] as Snapshot[] }));
  const last = useRef(0);

  const commit = useCallback((next: (s: Snapshot) => Snapshot) => {
    const now = Date.now();
    const fold = now - last.current < 450;
    last.current = now;
    setH((st) => {
      const n = next(st.cur);
      if (n === st.cur) return st;
      return { cur: n, past: fold ? st.past : [...st.past.slice(-80), st.cur], future: [] };
    });
  }, []);

  const setDesign = useCallback((f: (d: Design) => Design) => commit((s) => ({ ...s, design: f(s.design) })), [commit]);
  const setArt = useCallback((a: Artwork | null) => { last.current = 0; commit((s) => ({ ...s, art: a })); }, [commit]);

  const setName = useCallback((name: string) => commit(s => ({ ...s, name })), [commit]);
  // Capturing the finished outline belongs to the freeze action, not a new undo step.
  const setLocked = useCallback((locked: Snapshot["locked"]) => {
    setH(st => ({ ...st, cur: { ...st.cur, locked } }));
  }, []);

  const undo = useCallback(() => {
    last.current = 0;
    setH((st) => (st.past.length ? { cur: st.past[st.past.length - 1], past: st.past.slice(0, -1), future: [st.cur, ...st.future] } : st));
  }, []);
  const redo = useCallback(() => {
    last.current = 0;
    setH((st) => (st.future.length ? { cur: st.future[0], past: [...st.past, st.cur], future: st.future.slice(1) } : st));
  }, []);
  /** Switch to another clicker: a saved one keeps its `doc`, anything else becomes a new one. */
  const reset = useCallback((s: Content & { doc?: string }) => {
    const next = { ...s, doc: s.doc ?? newDoc() };
    last.current = 0;
    commit(() => next);
    last.current = 0;
  }, [commit]);

  return { ...h.cur, setName, setLocked, setDesign, setArt, undo, redo, reset, canUndo: h.past.length > 0, canRedo: h.future.length > 0 };
}
