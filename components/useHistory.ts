"use client";
import { useCallback, useRef, useState } from "react";
import { normalizeSnapshot, updateModelInSnapshot } from "@/lib/project";
import type { Artwork, Design, ProjectModel } from "@/lib/types";

export interface Snapshot {
  design: Design;
  art: Artwork | null;
  models?: ProjectModel[];
  activeModelId?: string;
}

interface HistoryState {
  cur: Snapshot;
  past: Snapshot[];
  future: Snapshot[];
  txBase: Snapshot | null;
}

/**
 * Design state with undo / redo, multi-model snapshot support, and
 * transactional preview/commit/cancel. Rapid edits (slider drags) are folded
 * into one history step.
 */
export function useHistory(initial: Snapshot) {
  const [h, setH] = useState<HistoryState>({
    cur: initial,
    past: [],
    future: [],
    txBase: null,
  });
  const last = useRef(0);

  const commit = useCallback((next: (s: Snapshot) => Snapshot) => {
    const now = Date.now();
    const fold = now - last.current < 450;
    last.current = now;
    setH((st) => {
      const n = next(st.cur);
      if (n === st.cur && !st.txBase) return st;
      const base = st.txBase ?? st.cur;
      if (n === base) return { ...st, cur: base, txBase: null };
      return {
        cur: n,
        past: fold ? st.past : [...st.past.slice(-80), base],
        future: [],
        txBase: null,
      };
    });
  }, []);

  const setSnapshot = useCallback(
    (f: (s: Snapshot) => Snapshot) => commit(f),
    [commit],
  );

  const setDesign = useCallback(
    (f: (d: Design) => Design) =>
      commit((s) => {
        const nextDesign = f(s.design);
        if (nextDesign === s.design) return s;
        if (!s.models || s.models.length === 0) {
          return { ...s, design: nextDesign };
        }
        const norm = normalizeSnapshot(s);
        return updateModelInSnapshot(norm, norm.activeModelId, (m) => ({
          ...m,
          design: nextDesign,
        }));
      }),
    [commit],
  );

  const setArt = useCallback(
    (a: Artwork | null) => {
      last.current = 0;
      commit((s) => {
        if (a === s.art) return s;
        if (!s.models || s.models.length === 0) {
          return { ...s, art: a };
        }
        const norm = normalizeSnapshot(s);
        return updateModelInSnapshot(norm, norm.activeModelId, (m) => ({
          ...m,
          art: a,
        }));
      });
    },
    [commit],
  );

  const beginTransaction = useCallback(() => {
    setH((st) => (st.txBase ? st : { ...st, txBase: st.cur }));
  }, []);

  const preview = useCallback((f: (s: Snapshot) => Snapshot) => {
    setH((st) => {
      const base = st.txBase ?? st.cur;
      const n = f(st.cur);
      if (n === st.cur && st.txBase) return st;
      return { ...st, cur: n, txBase: base };
    });
  }, []);

  const commitTransaction = useCallback((f?: (s: Snapshot) => Snapshot) => {
    last.current = 0;
    setH((st) => {
      const nextCur = f ? f(st.cur) : st.cur;
      const base = st.txBase ?? st.cur;
      if (nextCur === base) {
        return st.txBase ? { ...st, cur: base, txBase: null } : st;
      }
      return {
        cur: nextCur,
        past: [...st.past.slice(-80), base],
        future: [],
        txBase: null,
      };
    });
  }, []);

  const cancelTransaction = useCallback(() => {
    last.current = 0;
    setH((st) => (st.txBase ? { ...st, cur: st.txBase, txBase: null } : st));
  }, []);

  const undo = useCallback(() => {
    last.current = 0;
    setH((st) =>
      st.past.length
        ? {
            cur: st.past[st.past.length - 1],
            past: st.past.slice(0, -1),
            future: [st.cur, ...st.future],
            txBase: null,
          }
        : st,
    );
  }, []);

  const redo = useCallback(() => {
    last.current = 0;
    setH((st) =>
      st.future.length
        ? {
            cur: st.future[0],
            past: [...st.past, st.cur],
            future: st.future.slice(1),
            txBase: null,
          }
        : st,
    );
  }, []);

  const reset = useCallback((s: Snapshot) => {
    last.current = 0;
    setH((st) => ({
      cur: s,
      past: [...st.past.slice(-80), st.txBase ?? st.cur],
      future: [],
      txBase: null,
    }));
  }, []);

  const norm = normalizeSnapshot(h.cur);

  return {
    design: h.cur.design,
    art: h.cur.art,
    snapshot: h.cur,
    models: norm.models,
    activeModelId: norm.activeModelId,
    setDesign,
    setArt,
    setSnapshot,
    beginTransaction,
    preview,
    commitTransaction,
    cancelTransaction,
    inTransaction: h.txBase !== null,
    undo,
    redo,
    reset,
    canUndo: h.past.length > 0,
    canRedo: h.future.length > 0,
  };
}
