"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState } from "react";
import {
  Shapes, Type, Layers, Palette, Paintbrush, Keyboard, KeyRound, FlipVertical2, Ruler, FolderOpen, ImagePlus, X,
  Undo2, Redo2, RotateCcw, Moon, Sun, Download, Box, Square, Scissors, ChevronDown, Loader2, AlertTriangle, Sparkles, UnfoldVertical, Printer, Play,
} from "lucide-react";
import {
  DEFAULT_DESIGN, BEDS, starterDesign,
  type ApplyScope, type Artwork, type PieceEdit, type SelectedElement, type Tracer,
} from "@/lib/types";
import type { Starter } from "@/lib/starters";
import { artworkFromFile } from "@/lib/vectorize";
import { colorOf, visibleLayers } from "@/lib/colors";
import { mmToArt } from "@/lib/build";
import { parseProjectFile, serializeProjectFile } from "@/lib/models";
import {
  addModelToSnapshot, duplicateModelInSnapshot, removeModelFromSnapshot, switchActiveModel, updateModelInSnapshot,
} from "@/lib/project";
import { applyPropertyWithScope, countMatchingTargets, type PropertyPatch } from "@/lib/matching";
import type { ContextualOverlayContext, Picked, PickHit } from "./Viewport3D";
import type { Paths } from "@/lib/geom";
import { export3mf, exportStlZip, download } from "@/lib/export3mf";
import { useHistory } from "./useHistory";
import { useModel } from "./useModel";
import { Btn, cx } from "./ui";
import { Logo } from "./Logo";
import ArtworkPanel, { ArtColoursPanel } from "./ArtworkPanel";
import ColourPop from "./ColourPop";
import ContextualToolbar from "./ContextualToolbar";
import Canvas2D from "./Canvas2D";
import {
  StarterPanel, SilhouettePanel, LetteringPanel, ShellPanel, PalettePanel, SwitchPanel, CharmPanel,
  UndersidePanel, TolerancePanel, ProjectPanel, ArtPlacementPanel,
} from "./panels";

const Viewport3D = dynamic(() => import("./Viewport3D"), { ssr: false, loading: () => <div className="grid h-full place-items-center text-sm text-muted">Warming up the 3D view…</div> });

type Tab = "art" | "shape" | "text" | "shell" | "palette" | "colors" | "switch" | "charm" | "under" | "fit" | "project";
const I = "size-[18px]";
/** rail groups, by the part of the clicker they change; whole-clicker tools sit at the bottom */
const GROUPS: { label: string; tools: { id: Tab; label: string; icon: React.ReactNode }[] }[] = [
  { label: "Top", tools: [
    { id: "art", label: "Picture", icon: <ImagePlus className={I} /> },
    { id: "colors", label: "Colours", icon: <Paintbrush className={I} /> },
    { id: "text", label: "Lettering", icon: <Type className={I} /> },
  ] },
  { label: "Shell", tools: [
    { id: "shape", label: "Silhouette", icon: <Shapes className={I} /> },
    { id: "shell", label: "Wall", icon: <Layers className={I} /> },
    { id: "charm", label: "Charm", icon: <KeyRound className={I} /> },
    { id: "under", label: "Underside", icon: <FlipVertical2 className={I} /> },
  ] },
  { label: "Inside", tools: [
    { id: "switch", label: "Switch", icon: <Keyboard className={I} /> },
    { id: "fit", label: "Fit", icon: <Ruler className={I} /> },
  ] },
  { label: "", tools: [
    { id: "palette", label: "Palette", icon: <Palette className={I} /> },
    { id: "project", label: "Project", icon: <FolderOpen className={I} /> },
  ] },
];
const TABS = GROUPS.flatMap((g) => g.tools);

export default function Studio() {
  const h = useHistory({ design: DEFAULT_DESIGN, art: null });
  const {
    design, art, setDesign, setArt,
    snapshot, models, activeModelId, setSnapshot,
    beginTransaction, preview, commitTransaction, cancelTransaction,
  } = h;
  const [tracer, setTracer] = useState<Tracer>("custom");
  const [tab, setTab] = useState<Tab | null>("art");
  const [view, setView] = useState<"3d" | "2d">("3d");
  const [exploded, setExploded] = useState(true);
  const [slice, setSlice] = useState(false);
  const [play, setPlay] = useState(false);
  // play: put the clicker together, out of the way of panels, ready to press
  const startPlay = () => { setPlay(true); setView("3d"); setBedOpen(false); setTab(null); };
  const endPlay = useCallback(() => setPlay(false), []);
  const [dark, setDark] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedElement, setSelectedElement] = useState<SelectedElement | null>(null);
  const [hoveredElement, setHoveredElement] = useState<SelectedElement | null>(null);
  const [hoverPinned, setHoverPinned] = useState(false);
  const [activeScope, setActiveScope] = useState<ApplyScope>("element");
  const [recentColors, setRecentColors] = useState<string[]>([]);
  const [name, setName] = useState("my-clicker");
  const [locked, setLocked] = useState<Paths | null>(null);
  const [bedOpen, setBedOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [picked, setPicked] = useState<Picked>([]);
  const [multi, setMulti] = useState(false);
  // on narrow screens the panel covers the view anyway, so the model isn't shifted aside for it
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const q = window.matchMedia("(min-width: 900px)");
    const on = () => setWide(q.matches);
    on(); q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);

  useEffect(() => { document.documentElement.classList.toggle("dark", dark); }, [dark]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3500); return () => clearTimeout(t); }, [toast]);

  // all the heavy geometry runs in a web worker, so the page never freezes
  const { model, building, error: modelError } = useModel(design, art, locked, (f) => setToast(`Couldn't find the font “${f}” on Google Fonts`));

  /* eslint-disable react-hooks/set-state-in-effect -- capture the outline at the moment the footprint is frozen */
  useEffect(() => {
    if (design.shape.lock && !locked && model) setLocked(model.outline);
    if (!design.shape.lock && locked) setLocked(null);
  }, [design.shape.lock, locked, model]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // picked pieces must still exist in the picture
  const pick = art ? picked.filter((q) => art.pieces?.[q.piece]?.idx === q.idx) : [];
  const closePick = () => {
    setPicked([]);
    setMulti(false);
    setSelectedElement((prev) => (prev?.artRef ? null : prev));
  };
  const clearSelections = useCallback(() => {
    setSelected(null);
    setPicked([]);
    setMulti(false);
    setSelectedElement(null);
    setHoveredElement(null);
    setHoverPinned(false);
  }, [setSelected, setPicked, setMulti, setSelectedElement, setHoveredElement, setHoverPinned]);

  const effectiveSelectedElement = (() => {
    if (!selectedElement) return null;
    if (selectedElement.modelId !== activeModelId) return null;
    if (selectedElement.textId && !design.texts.some((t) => t.id === selectedElement.textId)) return null;
    if (design.elementOverrides?.[selectedElement.partKey]?.hide) return null;
    return selectedElement;
  })();

  const handleSelectElement = (el: SelectedElement | null) => {
    setSelectedElement(el);
    setHoverPinned(false);
    if (!el) return;
    if (el.textId) {
      setSelected(el.textId);
    } else if (!el.artRef) {
      setSelected(null);
      setPicked([]);
      setMulti(false);
    }
  };

  /** a click on the picture: pick that piece (Shift/Ctrl-click or "Select more" adds to the selection) */
  const onPick = (hit: PickHit | null) => {
    if (!hit || !art || !model?.artMap) { if (!multi) closePick(); return; }
    const add = multi || !!hit.add;
    const keep = add ? pick : [];
    // drop edits that never changed anything (keeps the list short), but keep what stays selected
    const list = art.pieces ?? [], kept: PieceEdit[] = [], moved = new Map<number, number>();
    list.forEach((e, i) => { if (e.color || e.lift || e.hide || keep.some((q) => q.piece === i)) { moved.set(i, kept.length); kept.push(e); } });
    const sel = keep.map((q) => ({ idx: q.idx, piece: moved.get(q.piece)! }));
    let at: number;
    if (hit.piece !== undefined && moved.has(hit.piece)) at = moved.get(hit.piece)!;
    else {
      const [x, y] = mmToArt(model.artMap, hit.x, hit.y);
      kept.push({ idx: hit.idx, x, y });
      at = kept.length - 1;
    }
    if (kept.length !== list.length || kept.some((e, i) => e !== list[i])) setArt({ ...art, pieces: kept });
    const has = sel.some((q) => q.piece === at);
    const nextPicked = add ? (has ? sel.filter((q) => q.piece !== at) : [...sel, { idx: hit.idx, piece: at }]) : [{ idx: hit.idx, piece: at }];
    setPicked(nextPicked);
    if (!add && nextPicked.length === 1) {
      const key = `art-${hit.idx}-p${at}`;
      const part = model.parts.find((p) => p.key === key);
      if (part) {
        const ov = design.elementOverrides?.[key];
        setSelectedElement({
          id: `${activeModelId}:${key}`,
          modelId: activeModelId,
          partKey: key,
          semanticType: part.semanticType ?? "artwork",
          matchKey: part.matchKey ?? `art-${hit.idx}`,
          label: part.name || key,
          stage: part.stage,
          color: ov?.color ?? part.color,
          material: ov?.material,
          bounds: part.bounds,
          artRef: { idx: hit.idx, piece: at },
        });
        setHoverPinned(false);
      }
    }
  };
  const animKey = design.starter ?? `${art?.src.length ?? 0}:${art?.colors ?? 0}:${art?.preset ?? ""}`;

  // a fresh picture goes straight onto the button
  const onNewArt = useCallback((a: Artwork) => {
    if (design.starter) {
      setSnapshot((s) => updateModelInSnapshot(s, activeModelId, (m) => ({
        ...m,
        design: { ...DEFAULT_DESIGN, bed: design.bed, colors: { ...DEFAULT_DESIGN.colors, plate: design.colors.plate } },
        art: a,
      })));
    } else setArt(a);
    clearSelections();
    setView("3d");
  }, [design, activeModelId, setSnapshot, setArt, clearSelections]);

  const onStarter = (id: Starter) => {
    if (design.starter !== id) {
      setSnapshot((s) => updateModelInSnapshot(s, activeModelId, (m) => ({
        ...m,
        design: starterDesign(id, design),
        art: null,
      })));
    }
    clearSelections();
    setView("3d");
    setExploded(false);
    setSlice(false);
    if (!wide) setTab(null);
  };

  const onSwitchModel = (id: string) => {
    if (id === activeModelId) return;
    cancelTransaction();
    setSnapshot((s) => switchActiveModel(s, id));
    clearSelections();
    setLocked(null);
  };
  const onAddModel = () => {
    cancelTransaction();
    setSnapshot((s) => addModelToSnapshot(s));
    clearSelections();
    setLocked(null);
  };
  const onDuplicateModel = (id: string) => {
    cancelTransaction();
    setSnapshot((s) => duplicateModelInSnapshot(s, id));
    clearSelections();
    setLocked(null);
  };
  const onDeleteModel = (id: string) => {
    if (models.length <= 1) return;
    cancelTransaction();
    setSnapshot((s) => removeModelFromSnapshot(s, id));
    clearSelections();
    setLocked(null);
  };

  // keyboard + paste
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) h.redo(); else h.undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); h.redo(); }
    };
    const p = async (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (!f) return;
      setToast("Reading your pasted picture…");
      try { onNewArt(await artworkFromFile(f, undefined, tracer)); } catch { setToast("Couldn't read that picture"); }
    };
    window.addEventListener("keydown", k); window.addEventListener("paste", p);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("paste", p); };
  }, [h, onNewArt, tracer]);

  const bed = BEDS.find((b) => b.id === design.bed) ?? BEDS[0];
  const doExport = async () => {
    if (!model) return;
    setExporting(true);
    try { download(await export3mf(model.parts, bed.w, bed.d, name, !!art?.twemoji), `${name || "clicker"}.3mf`); setToast("3MF ready. In Bambu Studio use File → Open Project (not Import), so the colours come with it."); }
    finally { setExporting(false); }
  };
  const save = () => {
    const payload = serializeProjectFile(name, snapshot);
    download(new Blob([JSON.stringify(payload)], { type: "application/json" }), `${name || "clicker"}.makerlab.json`);
  };
  const load = () => {
    const i = document.createElement("input");
    i.type = "file"; i.accept = ".json";
    i.onchange = async () => {
      const f = i.files?.[0]; if (!f) return;
      try {
        const loaded = parseProjectFile(await f.text());
        h.reset(loaded.snapshot);
        clearSelections();
        setLocked(null);
        if (loaded.snapshot.design.starter) { setView("3d"); setExploded(false); setSlice(false); }
        setName(loaded.name);
        setToast("Project opened");
      } catch { setToast("That file isn't a Clicker Labs project"); }
    };
    i.click();
  };

  const moveText = (id: string, x: number, y: number) => setDesign((d) => ({ ...d, texts: d.texts.map((t) => (t.id === id ? { ...t, x, y } : t)) }));
  const pickText = (id: string | null) => {
    setSelected(id);
    if (id) {
      setTab("text");
      const part = model?.parts.find((p) => p.textId === id || p.key === `txt-${id}`);
      if (part) {
        const ov = design.elementOverrides?.[part.key];
        setSelectedElement({
          id: `${activeModelId}:${part.key}`,
          modelId: activeModelId,
          partKey: part.key,
          semanticType: part.semanticType ?? "text",
          matchKey: part.matchKey ?? "text-lid",
          label: part.name || part.key,
          stage: part.stage,
          color: ov?.color ?? part.color,
          material: ov?.material,
          bounds: part.bounds,
          textId: id,
        });
        setHoverPinned(false);
      }
    } else {
      setSelectedElement((prev) => (prev?.textId ? null : prev));
    }
  };

  const props = { d: design, set: setDesign, model, art };
  const panel = (() => {
    switch (tab) {
      case "shape": return <SilhouettePanel {...props} />;
      case "text": return <LetteringPanel {...props} selected={selected} onSelect={pickText} />;
      case "shell": return <ShellPanel {...props} />;
      case "palette": return <PalettePanel {...props} />;
      case "colors": return design.starter ? <StarterPanel {...props} /> : <ArtColoursPanel art={art} setArt={setArt} d={design} set={setDesign} model={model} onPickPieces={() => { setPicked([]); setMulti(true); }} />;
      case "switch": return <SwitchPanel {...props} />;
      case "charm": return <CharmPanel {...props} />;
      case "under": return <UndersidePanel {...props} />;
      case "fit": return <TolerancePanel {...props} />;
      case "project": return (
        <ProjectPanel
          {...props}
          model={building ? null : model}
          name={name}
          setName={setName}
          onSave={save}
          onLoad={load}
          onStl={async () => model && download(await exportStlZip(model.parts, !!art?.twemoji), `${name}-stl.zip`)}
          models={models}
          activeModelId={activeModelId}
          onSwitchModel={onSwitchModel}
          onAddModel={onAddModel}
          onDuplicateModel={onDuplicateModel}
          onDeleteModel={onDeleteModel}
        />
      );
      default: return null;
    }
  })();
  const cur = TABS.find((t) => t.id === tab);
  const toggleTab = (t: Tab) => { endPlay(); setTab((c) => (c === t ? null : t)); };

  const seg = (on: boolean) => cx("flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-xs font-semibold transition", on ? "bg-sunk text-ink ring-1 ring-line-2" : "text-ink-2 hover:bg-sunk hover:text-ink");
  const tog = (on: boolean) => cx("flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-xs font-semibold transition", on ? "bg-accent-soft text-accent" : "text-ink-2 hover:bg-sunk hover:text-ink");
  const card = "rounded-2xl border border-line bg-panel/95 shadow-soft backdrop-blur";
  // "auto" is the dark textured build sheet, which reads well in both themes
  const plate = design.colors.plate === "auto" ? "#2b2e34" : design.colors.plate;
  const filaments = model ? [...new Set(model.parts.filter((p) => p.print).map((p) => p.color.toLowerCase()))] : [];
  const paletteColors = (() => {
    const cols: string[] = [];
    if (art) {
      for (const l of visibleLayers(art)) cols.push(colorOf(art, l.idx));
    }
    for (const c of Object.values(design.colors)) {
      if (c && c !== "auto") cols.push(c);
    }
    return [...new Set(cols.map((c) => c.toLowerCase()))];
  })();
  const syncPieceOverrides = (partKeys: string[], ch: Partial<PieceEdit>) => {
    setDesign((d) => {
      const cur = d.elementOverrides ?? {};
      const next = { ...cur };
      for (const key of partKeys) {
        const existing = next[key];
        if (!existing && ch.color === undefined && ch.lift === undefined && ch.hide === undefined) continue;
        const updated = { ...(existing ?? {}) };
        if ("color" in ch) {
          if (ch.color === undefined) delete updated.color;
          else updated.color = ch.color;
        }
        if ("lift" in ch) {
          if (ch.lift === undefined) delete updated.lift;
          else updated.lift = ch.lift;
        }
        if ("hide" in ch) {
          if (ch.hide === undefined) delete updated.hide;
          else updated.hide = ch.hide;
        }
        if (Object.keys(updated).length === 0) delete next[key];
        else next[key] = updated;
      }
      return { ...d, elementOverrides: Object.keys(next).length > 0 ? next : undefined };
    });
  };
  const renderContextualOverlay = (ctx: ContextualOverlayContext) => (
    <ContextualToolbar
      target={ctx.target}
      anchor={ctx.anchor}
      viewportSize={ctx.viewportSize}
      isHover={ctx.isHover}
      override={design.elementOverrides?.[ctx.target.partKey]}
      recentColors={recentColors}
      paletteColors={paletteColors}
      matchCounts={countMatchingTargets(snapshot, ctx.target)}
      activeScope={activeScope}
      onChangeScope={setActiveScope}
      onPreviewProperty={(patch) => {
        beginTransaction();
        if (effectiveSelectedElement?.id !== ctx.target.id) {
          setSelectedElement(ctx.target);
          setHoverPinned(false);
        }
        preview((s) => applyPropertyWithScope(s, ctx.target, activeScope, patch));
      }}
      onCommitProperty={(patch, scope) => {
        cancelTransaction();
        commitTransaction((s) => applyPropertyWithScope(s, ctx.target, scope, patch));
        if (patch.color) {
          const c = patch.color.toLowerCase();
          setRecentColors((prev) => [c, ...prev.filter((x) => x !== c)].slice(0, 8));
        }
        if (patch.hide) {
          setSelectedElement(null);
          setHoveredElement(null);
          setHoverPinned(false);
        }
      }}
      onCancelProperty={() => {
        cancelTransaction();
        setHoverPinned(false);
      }}
      onMoreAction={(action) => {
        const patch: PropertyPatch = action === "hide" ? { hide: true } : { reset: true };
        cancelTransaction();
        commitTransaction((s) => applyPropertyWithScope(s, ctx.target, activeScope, patch));
        if (action === "hide") {
          setSelectedElement(null);
          setHoveredElement(null);
          setHoverPinned(false);
        }
      }}
      onPointerEnterToolbar={() => {
        if (!effectiveSelectedElement && hoveredElement) {
          setSelectedElement(hoveredElement);
          setHoverPinned(true);
        }
      }}
      onPointerLeaveToolbar={() => {
        if (hoverPinned && !h.inTransaction) {
          setSelectedElement(null);
          setHoverPinned(false);
        }
      }}
    />
  );

  const panelHead = (label: string) => (
    <header className="flex shrink-0 items-center gap-3 border-b border-line py-3 pl-[18px] pr-3">
      <h2 className="min-w-0 flex-1 truncate font-display text-[19px] font-semibold leading-tight">{label}</h2>
      <button type="button" onClick={() => setTab(null)} aria-label="Close panel" title="Close" className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-sunk hover:text-ink"><X className="size-4" /></button>
    </header>
  );
  const panelBox = cx(card, "absolute left-3 top-3 z-20 flex max-h-[calc(100%-24px)] w-[344px] flex-col overflow-hidden !bg-panel");

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      {/* top bar */}
      <header className="flex h-[60px] shrink-0 items-center gap-3 border-b border-line bg-panel px-4">
        <Logo />
        <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Project name" spellCheck={false}
          className="ml-3 hidden w-40 rounded-lg bg-transparent px-2.5 py-1.5 text-[14px] font-semibold text-ink outline-none transition hover:bg-sunk focus:bg-sunk md:block" />
        <div className="hidden items-center gap-0.5 border-l border-line pl-2 md:flex">
          <Btn variant="ghost" className="!px-2" onClick={h.undo} disabled={!h.canUndo} title="Undo (Ctrl+Z)"><Undo2 className="size-4" /></Btn>
          <Btn variant="ghost" className="!px-2" onClick={h.redo} disabled={!h.canRedo} title="Redo (Ctrl+Shift+Z)"><Redo2 className="size-4" /></Btn>
          <Btn variant="ghost" className="!px-2" onClick={() => { h.reset({ design: DEFAULT_DESIGN, art: null }); clearSelections(); setLocked(null); }} title="Start over"><RotateCcw className="size-4" /></Btn>
        </div>
        <div className="flex-1" />
        <div className="flex rounded-full bg-sunk p-[3px]" role="group" aria-label="Theme">
          <button type="button" title="Light" aria-pressed={!dark} onClick={() => setDark(false)} className={cx("grid size-7 place-items-center rounded-full transition", !dark ? "bg-panel text-ink shadow-sm" : "text-muted")}><Sun className="size-3.5" /></button>
          <button type="button" title="Dark" aria-pressed={dark} onClick={() => setDark(true)} className={cx("grid size-7 place-items-center rounded-full transition", dark ? "bg-panel text-ink shadow-sm" : "text-muted")}><Moon className="size-3.5" /></button>
        </div>
        <div className="relative">
          <button type="button" onClick={() => setBedOpen(!bedOpen)} title="Printer bed"
            className={cx("flex h-9 items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] font-semibold transition", bedOpen ? "bg-sunk text-ink" : "text-ink-2 hover:bg-sunk hover:text-ink")}>
            <Printer className="size-4" />{bed.label.split(" ")[0]}<ChevronDown className="size-3.5" />
          </button>
          {bedOpen && (
            <div className="pop-in absolute right-0 z-40 mt-2 w-60 rounded-2xl border border-line bg-panel p-1.5 shadow-soft">
              {BEDS.map((b) => (
                <button key={b.id} type="button" onClick={() => { setDesign((d) => ({ ...d, bed: b.id })); setBedOpen(false); }}
                  className={cx("flex w-full justify-between rounded-xl px-3 py-2 text-left text-xs hover:bg-sunk", b.id === bed.id && "bg-accent-soft font-semibold")}>
                  {b.label}<span className="text-muted">{b.w}×{b.d}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <Btn variant="outline" className="h-9" onClick={load}>Open</Btn>
        <Btn variant="outline" className="h-9" onClick={save}>Save</Btn>
        <button type="button" className="export-key" onClick={doExport} disabled={!model || building || exporting}><Download className="size-4" />{exporting ? "Packing…" : "Export 3MF"}</button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* keycap rail, grouped by part */}
        <nav aria-label="Tools" className="rail scroll-thin relative z-30 flex w-[76px] shrink-0 flex-col items-center gap-1 border-r border-line bg-panel pb-3 pt-3">
          {GROUPS.map((g, gi) => (
            <div key={gi} className={cx("flex flex-col items-center gap-2", gi > 0 && g.label && "mt-2 border-t border-line pt-3", !g.label && "mt-auto pt-3")}>
              {g.label && <span className="-mb-0.5 text-[10.5px] font-semibold text-muted">{g.label}</span>}
              {g.tools.map((t) => (
                <button key={t.id} type="button" onClick={() => toggleTab(t.id)} aria-label={t.label} aria-pressed={tab === t.id} className="key group">
                  <span className="cap">{t.icon}</span>
                  {t.id === "art" && (art || design.starter) && tab !== "art" && <span className="absolute right-1 top-1 z-[2] size-2 rounded-full bg-accent ring-2 ring-[var(--cap-top)]" />}
                  {t.id === "text" && design.texts.length > 0 && <span className="absolute -right-1.5 -top-1.5 z-[2] grid h-[17px] min-w-[17px] place-items-center rounded-full bg-ink px-1 text-[10px] font-bold text-panel">{design.texts.length}</span>}
                  {tab !== t.id && (
                    <span className="pointer-events-none absolute left-[calc(100%+14px)] top-1/2 z-50 -translate-y-1/2 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-[12.5px] font-semibold text-panel opacity-0 shadow-soft transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                      {t.label}
                    </span>
                  )}
                </button>
              ))}
            </div>
          ))}
        </nav>

      {/* everything floats over the viewport */}
      <main className="relative min-w-0 flex-1 overflow-hidden bg-viewport">
        <div className="absolute inset-0">
        {view === "3d" ? (
          <Viewport3D model={model} selected={selected} onSelect={pickText} picked={pick} onPick={onPick} animKey={`${activeModelId}:${animKey}`} building={building}
            starter={design.starter} focus={tab} inset={tab && wide ? 356 : 0} onOpen={(t) => setTab(t as Tab)} play={play} onPlayEnd={endPlay}
            modelId={activeModelId} elementOverrides={design.elementOverrides} selectedElement={effectiveSelectedElement}
            onSelectElement={handleSelectElement} onHoverElement={setHoveredElement} renderContextualOverlay={renderContextualOverlay}
            onMoveText={(id, dx, dy) => setDesign((d) => ({ ...d, texts: d.texts.map((t) => (t.id === id ? { ...t, x: Math.round((t.x + dx) * 10) / 10, y: Math.round((t.y + dy) * 10) / 10 } : t)) }))}
            opts={{ exploded: exploded && !play, slice: slice && !play, bed, plate, dark }} />
        ) : (
          <Canvas2D model={model} design={design} art={art} selected={selected} dark={dark} picked={pick} onPick={onPick}
            onSelect={pickText}
            onMoveText={moveText}
            onMoveArt={(x, y) => setDesign((d) => ({ ...d, shape: { ...d.shape, artX: x, artY: y } }))}
            onMoveSwitch={(x, y) => setDesign((d) => ({ ...d, mech: { ...d.mech, auto: false, x, y } }))} />
        )}
        </div>
        {building && (
          <div className={cx("build-chip pointer-events-none absolute left-1/2 top-3 z-20 -translate-x-1/2", !model && "now")} role="status">
            <div className="flex items-center gap-2 rounded-full border border-line bg-panel px-3.5 py-2 text-xs font-semibold text-ink-2 shadow-soft">
              <Loader2 className="size-3.5 animate-spin text-accent" />{model ? "Updating…" : "Building your clicker…"}
            </div>
          </div>
        )}

        {/* floating panel */}
        {cur && tab !== "art" && (
          <section key={tab} className={cx(panelBox, "pop-in")}>
            {panelHead(cur.label)}
            <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">{panel}</div>
          </section>
        )}
        {/* the picture panel stays mounted so a trace keeps running when it is closed */}
        <section className={cx(panelBox, tab !== "art" && "hidden")}>
          {panelHead("Picture")}
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
            <ArtworkPanel starter={design.starter} onStarter={onStarter} tracer={tracer} setTracer={setTracer} art={art} setArt={setArt} onNewArt={onNewArt}>
              {design.starter ? <StarterPanel {...props} /> : <ArtPlacementPanel {...props} />}
            </ArtworkPanel>
          </div>
        </section>

        {!play && <>
        {/* view controls */}
        <div className={cx(card, "absolute right-3 top-3 z-10 flex items-center gap-0.5 p-1")}>
          <button type="button" className={seg(view === "2d")} onClick={() => setView("2d")}><Square className="size-3.5" />Flat</button>
          <button type="button" className={seg(view === "3d")} onClick={() => setView("3d")}><Box className="size-3.5" />3D</button>
          {view === "3d" && (
            <>
              <span className="mx-1 h-5 w-px bg-line" />
              <button type="button" aria-pressed={exploded} title={exploded ? "Put the parts back together" : "Pull the parts apart"} className={tog(exploded)} onClick={() => setExploded(!exploded)}><UnfoldVertical className="size-3.5" />Explode</button>
              <button type="button" aria-pressed={slice} title="Cut it in half to see inside" className={tog(slice)} onClick={() => setSlice(!slice)}><Scissors className="size-3.5" />Slice</button>
            </>
          )}
          <span className="mx-1 h-5 w-px bg-line" />
          <button type="button" title="Press your clicker" disabled={!model || building} className="export-key sm" onClick={startPlay}><Play className="size-3.5 fill-current" />Play</button>
        </div>

        {/* status */}
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2">
          {model && (
            <div className={cx(card, "flex items-center gap-3 px-3.5 py-2 text-xs font-semibold text-ink-2")}>
              <span className="tabular-nums">{model.dims.w.toFixed(1)} × {model.dims.d.toFixed(1)} × {model.dims.top.toFixed(1)} mm</span>
              <span className="h-3 w-px bg-line" />
              <span>{filaments.length} {filaments.length === 1 ? "colour" : "colours"}</span>
            </div>
          )}
        </div>
        {art && (pick.length > 0 || multi) && (
          <div className="absolute right-3 top-[60px] z-30">
            <ColourPop art={art} picked={pick} setArt={setArt} multi={multi} setMulti={setMulti} onClose={closePick} elementOverrides={design.elementOverrides} onSyncOverrides={syncPieceOverrides} />
          </div>
        )}
        <div className="pointer-events-none absolute bottom-3 right-3 z-10 flex w-[232px] flex-col items-stretch gap-2">
          {modelError && <div role="alert" className="rounded-xl bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-900">{modelError}</div>}
          {model && model.notes.map((w) => (
            <div key={w} className="pop-in pointer-events-auto flex gap-2 rounded-xl border border-mint/25 bg-panel px-3 py-2.5 text-xs font-medium text-ink-2 shadow-soft">
              <Sparkles className="size-4 shrink-0 text-mint" />{w}
            </div>
          ))}
          {model && model.warnings.map((w) => (
            <div key={w} className="pop-in pointer-events-auto rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-900 shadow-soft dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-100">
              <div className="flex gap-2"><AlertTriangle className="size-4 shrink-0" />{w}</div>
              {!design.fit.autoGrow && <button type="button" onClick={() => setDesign((d) => ({ ...d, fit: { ...d.fit, autoGrow: true } }))} className="ml-6 mt-1.5 rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white">Fix it for me</button>}
            </div>
          ))}
          {filaments.length > 0 && (
            <div className={cx(card, "hidden px-3 pb-3 pt-2.5 lg:block")}>
              <div className="mb-2 text-xs font-semibold text-muted">Load these filaments</div>
              <div className="grid grid-cols-4 gap-x-1.5 gap-y-2">
                {filaments.map((c, i) => (
                  <div key={c} className="flex flex-col items-center gap-1 text-[10.5px] font-semibold tabular-nums text-muted" title={c}>
                    <span className="spool" style={{ "--c": c } as React.CSSProperties} />{i + 1}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        </>}
        {toast && <div className="pop-in absolute left-1/2 top-16 z-30 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-panel shadow-soft">{toast}</div>}
      </main>
      </div>
    </div>
  );
}
