"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { enrichPart, type Model, type Part } from "@/lib/build";
import type { BuildReply, BuildRequest } from "@/lib/build.worker";
import type { Artwork, Design } from "@/lib/types";
import type { Paths } from "@/lib/geom";

function sameGeometryDesign(a: Design, b: Design): boolean {
  if (a === b) return true;
  return (
    a.starter === b.starter &&
    a.sculpt === b.sculpt &&
    a.shape === b.shape &&
    a.texts === b.texts &&
    a.shell === b.shell &&
    a.colors === b.colors &&
    a.relief === b.relief &&
    a.mech === b.mech &&
    a.charm === b.charm &&
    a.under === b.under &&
    a.fit === b.fit &&
    a.bed === b.bed
  );
}

/** Builds the model in a worker; returns the newest finished model and whether a build is running. */
export function useModel(design: Design, art: Artwork | null, locked: Paths | null, onMissingFont: (f: string) => void) {
  const [rawModel, setRawModel] = useState<Model | null>(null);
  const [error, setError] = useState<string | null>(null);
  type Inputs = { design: Design; art: Artwork | null; locked: Paths | null };
  const [builtFor, setBuiltFor] = useState<Inputs | null>(null);
  const sent = useRef(new Map<number, Inputs>());
  const lastRequested = useRef<Inputs | null>(null);
  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);
  const old = useRef<Model | null>(null);
  const missing = useRef(onMissingFont);
  useEffect(() => { missing.current = onMissingFont; });

  useEffect(() => {
    const w = new Worker(new URL("../lib/build.worker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    w.onmessage = (e: MessageEvent<BuildReply>) => {
      const r = e.data;
      const inp = sent.current.get(r.id);
      sent.current.delete(r.id);
      if (r.id !== seq.current) return; // stale
      if (inp) setBuiltFor(inp);
      setError(r.ok ? null : r.error);
      if (!r.ok) {
        setRawModel(null);
        return;
      }
      r.missing.forEach((f) => missing.current(f));
      const baseInp = inp ?? lastRequested.current;
      const parts: Part[] = r.model.parts.map((p) => {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(p.pos, 3));
        if (p.nrm) geo.setAttribute("normal", new THREE.BufferAttribute(p.nrm, 3)); else geo.computeVertexNormals();
        const part: Part = { key: p.key, name: p.name, color: p.color, stage: p.stage, print: p.print, geo };
        return baseInp ? enrichPart(part, baseInp.design, baseInp.art) : part;
      });
      const m: Model = { ...r.model, parts };
      const prev = old.current;
      old.current = m;
      setRawModel(m);
      // free the GPU buffers of the model we just replaced
      if (prev) setTimeout(() => prev.parts.forEach((p) => p.geo.dispose()), 800);
    };
    return () => {
      w.terminate();
      worker.current = null;
      lastRequested.current = null;
    };
  }, []);

  useEffect(() => {
    const prev = lastRequested.current;
    if (prev && sameGeometryDesign(prev.design, design) && prev.art === art && prev.locked === locked) {
      return;
    }
    const nextInp: Inputs = { design, art, locked };
    lastRequested.current = nextInp;
    const id = ++seq.current;
    sent.current.clear();
    sent.current.set(id, nextInp);
    worker.current?.postMessage({ id, design, art, locked } satisfies BuildRequest);
  }, [design, art, locked]);

  const model = useMemo<Model | null>(() => {
    if (!rawModel) return null;
    const overrides = design.elementOverrides;
    if (!overrides) return rawModel;
    return {
      ...rawModel,
      parts: rawModel.parts.map((p) => {
        const ov = overrides[p.key];
        if (!ov) return p;
        return {
          ...p,
          color: ov.color ?? p.color,
          print: ov.hide ? false : p.print,
        };
      }),
    };
  }, [rawModel, design.elementOverrides]);

  const building =
    !builtFor ||
    !sameGeometryDesign(builtFor.design, design) ||
    builtFor.art !== art ||
    builtFor.locked !== locked;
  return { model, building, error: building ? null : error };
}
