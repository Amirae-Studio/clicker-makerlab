"use client";
import { useCallback, useRef, useState } from "react";
import type { Artwork, Design } from "@/lib/types";

export interface Snapshot { design: Design; art: Artwork | null }

/**
 * Design state with undo / redo. Rapid edits (slider drags) are folded
 * into one history step.
 */
export function useHistory(initial: Snapshot) {
  const [h, setH] = useState({ cur: initial, past: [] as Snapshot[], future: [] as Snapshot[] });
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

  const undo = useCallback(() => {
    last.current = 0;
    setH((st) => (st.past.length ? { cur: st.past[st.past.length - 1], past: st.past.slice(0, -1), future: [st.cur, ...st.future] } : st));
  }, []);
  const redo = useCallback(() => {
    last.current = 0;
    setH((st) => (st.future.length ? { cur: st.future[0], past: [...st.past, st.cur], future: st.future.slice(1) } : st));
  }, []);
  const reset = useCallback((s: Snapshot) => { last.current = 0; commit(() => s); }, [commit]);

  return { design: h.cur.design, art: h.cur.art, setDesign, setArt, undo, redo, reset, canUndo: h.past.length > 0, canRedo: h.future.length > 0 };
}
