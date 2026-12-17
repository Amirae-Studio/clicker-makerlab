"use client";
import { useEffect, useRef, useState, useMemo } from "react";
import * as THREE from "three";
import type { Model } from "@/lib/build";
import type { BuildReply, BuildRequest } from "@/lib/build.worker";
import type { Artwork, Design } from "@/lib/types";
import type { Paths } from "@/lib/geom";
import { validateShellGeometry, isSafeToBuild } from "@/lib/validate";

/** Builds the model in a worker; returns the newest finished model and whether a build is running. */
export function useModel(design: Design, art: Artwork | null, locked: Paths | null, onMissingFont: (f: string) => void) {
  const [model, setModel] = useState<Model | null>(null);
  type Inputs = { design: Design; art: Artwork | null; locked: Paths | null };
  const [builtFor, setBuiltFor] = useState<Inputs | null>(null);
  const sent = useRef(new Map<number, Inputs>());
  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);
  const old = useRef<Model | null>(null);
  const missing = useRef(onMissingFont);
  useEffect(() => { missing.current = onMissingFont; });

  // Run validation whenever design changes (for early UI feedback)
  const validation = useMemo(() => validateShellGeometry(design), [design]);
  const buildBlocked = useMemo(() => !isSafeToBuild(design), [design]);

  useEffect(() => {
    const w = new Worker(new URL("../lib/build.worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    w.onmessage = (e: MessageEvent<BuildReply>) => {
      const r = e.data;
      const inp = sent.current.get(r.id);
      sent.current.delete(r.id);
      if (r.id !== seq.current) return; // stale
      if (inp) setBuiltFor(inp);
      if (!r.ok) { console.error("build failed:", r.error); return; }
      r.missing.forEach((f) => missing.current(f));
      const parts = r.model.parts.map((p) => {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(p.pos, 3));
        if (p.nrm) geo.setAttribute("normal", new THREE.BufferAttribute(p.nrm, 3)); else geo.computeVertexNormals();
        return { key: p.key, name: p.name, color: p.color, stage: p.stage, print: p.print, geo };
      });
      const m: Model = { ...r.model, parts };
      const prev = old.current;
      old.current = m;
      setModel(m);
      // free the GPU buffers of the model we just replaced
      if (prev) setTimeout(() => prev.parts.forEach((p) => p.geo.dispose()), 800);
    };
    return () => { w.terminate(); worker.current = null; };
  }, []);

  useEffect(() => {
    // Don't send to worker if validation fails
    if (buildBlocked) {
      return;
    }
    const timer = setTimeout(() => {
      const id = ++seq.current;
      sent.current.clear();
      sent.current.set(id, { design, art, locked });
      worker.current?.postMessage({ id, design, art, locked } satisfies BuildRequest);
    }, 35);
    return () => clearTimeout(timer);
  }, [design, art, locked, buildBlocked]);

  const building = !builtFor || builtFor.design !== design || builtFor.art !== art || builtFor.locked !== locked;
  return { model, building, validation, buildBlocked };
}
