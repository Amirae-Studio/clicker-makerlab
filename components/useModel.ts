"use client";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { Model } from "@/lib/build";
import type { BuildReply, BuildRequest, FitReply, FitRequest } from "@/lib/build.worker";
import type { FitResult } from "@/lib/fitCheck";
import type { Artwork, Design } from "@/lib/types";
import type { Paths } from "@/lib/geom";
import type { Paint } from "@/lib/filaments";

/** Builds the model in a worker; returns the newest finished model and whether a build is running. */
export function useModel(design: Design, art: Artwork | null, locked: Paths | null, onMissingFont: (f: string) => void, paint: Paint | null = null) {
  const [model, setModel] = useState<Model | null>(null);
  const [error, setError] = useState<string | null>(null);
  type Inputs = { design: Design; art: Artwork | null; locked: Paths | null; paint: Paint | null };
  const [builtFor, setBuiltFor] = useState<Inputs | null>(null);
  const sent = useRef(new Map<number, Inputs>());
  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);
  const pending = useRef<{ resolve: (r: FitResult) => void; reject: (e: Error) => void } | null>(null);
  const old = useRef<Model | null>(null);
  const missing = useRef(onMissingFont);
  useEffect(() => { missing.current = onMissingFont; });

  useEffect(() => {
    const w = new Worker(new URL("../lib/build.worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    w.onerror = () => {
      pending.current?.reject(new Error("The geometry worker stopped. Reload the page to retry."));
      pending.current = null;
    };
    w.onmessage = (e: MessageEvent<BuildReply | FitReply>) => {
      const r = e.data;
      if ("kind" in r) {
        if (r.id !== seq.current) return;
        if ("error" in r) pending.current?.reject(new Error(r.error));
        else pending.current?.resolve(r.result);
        pending.current = null;
        return;
      }
      const inp = sent.current.get(r.id);
      sent.current.delete(r.id);
      if (r.id !== seq.current) return; // stale
      if (inp) setBuiltFor(inp);
      setError(r.ok ? null : r.error);
      if (!r.ok) {
        setModel(null);
        return;
      }
      r.missing.forEach((f) => missing.current(f));
      const parts = r.model.parts.map((p) => {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(p.pos, 3));
        if (p.nrm) geo.setAttribute("normal", new THREE.BufferAttribute(p.nrm, 3)); else geo.computeVertexNormals();
        return { key: p.key, name: p.name, color: p.color, stage: p.stage, print: p.print, upright: p.upright, look: p.look, geo };
      });
      const m: Model = { ...r.model, parts };
      const prev = old.current;
      old.current = m;
      setModel(m);
      // free the GPU buffers of the model we just replaced
      if (prev) setTimeout(() => prev.parts.forEach((p) => p.geo.dispose()), 800);
    };
    return () => { w.terminate(); worker.current = null; pending.current?.reject(new Error("Editor closed.")); };
  }, []);

  useEffect(() => {
    const id = ++seq.current;
    pending.current?.reject(new Error("The design changed. Please try exporting again."));
    pending.current = null;
    sent.current.clear();
    sent.current.set(id, { design, art, locked, paint });
    worker.current?.postMessage({ id, design, art, locked, paint } satisfies BuildRequest);
  }, [design, art, locked, paint]);

  const building = !builtFor || builtFor.design !== design || builtFor.art !== art || builtFor.locked !== locked || builtFor.paint !== paint;
  const checkExport = (optimize: boolean) => new Promise<FitResult>((resolve, reject) => {
    if (building || !model || !worker.current || pending.current) throw new Error("Wait for the current design to finish building.");
    worker.current.postMessage({ kind: "fit", id: seq.current, optimize } satisfies FitRequest);
    pending.current = { resolve, reject };
  });
  return { model, building, checkExport, error: building ? null : error };
}
