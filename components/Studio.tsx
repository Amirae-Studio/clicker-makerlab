"use client";
import dynamic from "next/dynamic";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  Shapes, Type, Box as ShellIcon, Grid3x3, Paintbrush, Keyboard, KeyRound, FlipVertical2, Ruler, FolderOpen, ImagePlus, LayoutGrid, X,
  Crown, Undo2, Redo2, RotateCcw, Moon, Sun, Download, Box, Square, Scissors, ChevronDown, Loader2, AlertTriangle, Sparkles, UnfoldVertical, Printer, Play, Hand, Disc3,
} from "lucide-react";
import { DEFAULT_CLICKER } from "@/lib/defaultClicker";
import { DEFAULT_DESIGN, BEDS, edgePicture, starterDesign, type Artwork, type PieceEdit } from "@/lib/types";
import type { SwitchName } from "@/lib/clickSound";
import type { SwitchView } from "@/lib/cherryMx";
import { HAND_CREDIT, HAND_LENGTH } from "@/lib/hand";
import { readKitItem, type KitProject, type Project } from "@/lib/starterKits";
import type { Starter } from "@/lib/starters";
import { artworkFromFile } from "@/lib/vectorize";
import { mmToArt, type Part } from "@/lib/build";
import type { Picked, PickHit } from "./Viewport3D";
import { pickerPalette, replaceFilament } from "@/lib/colors";
import { export3mf, exportStlZip, download, filamentColors, printGroups, readProjectFile, TWEMOJI_CREDIT, zipProject } from "@/lib/export3mf";
import { exportObj } from "@/lib/exportObj";
import { renderCover } from "@/lib/clickerPreview";
import { HostContext, type LayerHeight } from "@/lib/host";
import { isProStarter, proNeeds, proUses, type ProUse } from "@/lib/pro";
import { loadPrefs, savePrefs, shadeCard, toPaint, type FilamentPrefs } from "@/lib/filaments";
import { useHistory } from "./useHistory";
import { useProGate } from "./Pro";
import { FitDialog, type ExportState, type Format } from "./FitDialog";
import { useModel } from "./useModel";
import { Btn, ColorPick, cx, PaletteContext, Toggle } from "./ui";
import FilamentsPanel from "./FilamentsPanel";
import { Logo } from "./Logo";
import ArtworkPanel from "./ArtworkPanel";
import StartersPanel from "./StartersPanel";
import ColourPop from "./ColourPop";
import Canvas2D from "./Canvas2D";
import {
  ShapePanel, LetteringPanel, ShellPanel, PatternPanel, SwitchPanel, CharmPanel,
  UndersidePanel, TolerancePanel, ProjectPanel,
} from "./panels";

const Viewport3D = dynamic(() => import("./Viewport3D"), { ssr: false, loading: () => <div className="grid h-full place-items-center text-sm text-muted">Warming up the 3D view…</div> });

type Tab = "starters" | "art" | "shape" | "text" | "shell" | "pattern" | "switch" | "charm" | "under" | "fit" | "project" | "filaments";
const I = "size-[22px]";
/** rail groups, everyday tools first. A folded group opens on request; whole-clicker tools sit at the bottom */
const GROUPS: { label: string; fold?: boolean; tools: { id: Tab; label: string; title?: string; icon: React.ReactNode }[] }[] = [
  { label: "Basic", tools: [
    { id: "starters", label: "Starters", icon: <LayoutGrid className={I} /> },
    { id: "art", label: "Custom", title: "Custom: your picture, emoji or words", icon: <ImagePlus className={I} /> },
    { id: "shell", label: "Shell", icon: <ShellIcon className={I} /> },
    { id: "pattern", label: "Pattern", title: "Wall pattern", icon: <Grid3x3 className={I} /> },
    { id: "charm", label: "Keychain", icon: <KeyRound className={I} /> },
  ] },
  { label: "Advanced", fold: true, tools: [
    { id: "text", label: "Text", icon: <Type className={I} /> },
    { id: "under", label: "Underside", icon: <FlipVertical2 className={I} /> },
    { id: "shape", label: "Shape", icon: <Shapes className={I} /> },
  ] },
  { label: "Inside", tools: [
    { id: "switch", label: "Switch", icon: <Keyboard className={I} /> },
    { id: "fit", label: "Fit", icon: <Ruler className={I} /> },
  ] },
  { label: "", tools: [
    { id: "filaments", label: "Filaments", title: "My filaments", icon: <Disc3 className={I} /> },
    { id: "project", label: "Project", icon: <FolderOpen className={I} /> },
  ] },
];
const TABS = GROUPS.flatMap((g) => g.tools);

export default function Studio() {
  const host = useContext(HostContext);
  const h = useHistory(DEFAULT_CLICKER);
  const { design, art, name, locked, pro, included, setDesign, setArt, setName, setLocked } = h;
  const [tab, setTab] = useState<Tab | null>("art");
  const [advanced, setAdvanced] = useState(false);
  const [view, setView] = useState<"3d" | "2d" | "unavailable">("3d");
  const [exploded, setExploded] = useState(true);
  const [slice, setSlice] = useState(false);
  const [hand, setHand] = useState(false);
  const [play, setPlay] = useState(false);
  const [mxName, setMxName] = useState<SwitchName>("Blue");
  const [mxView, setMxView] = useState<SwitchView | null>("cutaway");
  const [mxDepth, setMxDepth] = useState(0);
  const [playView, setPlayView] = useState<SwitchView | null>(null);
  // Inspection is temporary. Closing the panel restores the previous view.
  const inspection = play ? playView : tab === "switch" ? mxView : null;
  const split = !play && (inspection ? inspection === "exploded" : exploded);
  const cut = inspection ? inspection === "cutaway" : slice;
  // the hand holds the whole clicker, so pulling it apart, cutting it or inspecting the switch puts the hand away
  const inHand = hand && !split && !cut && !inspection;
  const toggleHand = () => { setHand(!inHand); if (!inHand) { setMxView(null); setExploded(false); setSlice(false); } };
  const changeView = (mode: SwitchView) => { setView("3d"); setMxView(mode); };
  const startPlay = () => { setPlayView(inspection === "exploded" ? null : inspection); setPlay(true); setView("3d"); setBedOpen(false); setTab(null); };
  const endPlay = useCallback(() => setPlay(false), []);
  const onUnavailable = useCallback(() => {
    setPlay(false);
    setView("unavailable");
  }, []);
  // The layout applies the saved theme before the loading screen paints.
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const chooseTheme = (next: boolean) => {
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("clicker-labs.theme", next ? "dark" : "light");
    } catch { /* Keep the choice for this session if storage is blocked. */ }
  };
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedPart, setSelectedPart] = useState<string | null>(null);
  const [bedOpen, setBedOpen] = useState(false);
  const [exporting, setExporting] = useState<ExportState | null>(null);
  const exportId = useRef(0);
  const closeExport = () => { exportId.current++; setExporting(null); };
  useEffect(() => () => { exportId.current++; }, []);
  const [toast, setToast] = useState<string | null>(null);
  const { access, ask, dialog: proDialog } = useProGate(setToast);
  /** Panel edits. One that adds a Pro feature waits until MakerLab confirms it. */
  const editDesign: typeof setDesign = (f) => {
    if (!access) return setDesign(f);
    const had = proNeeds({ design, pro, included });
    const added = proNeeds({ design: f(design), pro, included }).find((use) => !had.includes(use));
    if (!added) return setDesign(f);
    void ask(added).then((ok) => { if (ok) setDesign(f); });
  };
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

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), Math.max(3500, toast.length * 60)); return () => clearTimeout(t); }, [toast]);

  // the user's own spools belong to this browser, not to the design
  const [spoolPrefs, setSpoolPrefs] = useState<FilamentPrefs>(loadPrefs);
  useEffect(() => savePrefs(spoolPrefs), [spoolPrefs]);
  // renaming a spool must not rebuild the model
  const paintKey = JSON.stringify(toPaint(spoolPrefs));
  const paint = useMemo(() => JSON.parse(paintKey) as ReturnType<typeof toPaint>, [paintKey]);
  const useMine = (on: boolean) => {
    setSpoolPrefs((p) => ({ ...p, on }));
    if (on && !spoolPrefs.spools.some((s) => s.on)) setTab("filaments");
  };

  // all the heavy geometry runs in a web worker, so the page never freezes
  const { model, building, checkExport, error: modelError } = useModel(design, art, locked ?? null, (f) => setToast(`Couldn't find the font “${f}” on Google Fonts`), paint);

  // A recessed picture is built from the cap outline. Freezing the larger
  // shell as the input would add the wall and clearance a second time.
  const freezeCap = !!art && edgePicture(design) && design.mech.kind === "stem";
  useEffect(() => {
    if (design.shape.lock && !locked && model && !building) setLocked(freezeCap ? model.lidOutline : model.outline);
    if (!design.shape.lock && locked) setLocked(undefined);
  }, [design.shape.lock, freezeCap, locked, model, building, setLocked]);

  // picked pieces must still exist in the picture
  const pick = art ? picked.filter((q) => art.pieces?.[q.piece]?.idx === q.idx) : [];
  const closePick = () => { setPicked([]); setMulti(false); setSelectedPart(null); };
  /** a click on the picture: pick that piece (Shift/Ctrl-click or "Select more" adds to the selection) */
  const onPick = (hit: PickHit | null) => {
    if (!hit || !art || !model?.artMap) { if (!multi) closePick(); return; }
    setSelectedPart(null);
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
    setPicked(add ? (has ? sel.filter((q) => q.piece !== at) : [...sel, { idx: hit.idx, piece: at }]) : [{ idx: hit.idx, piece: at }]);
  };
  const animKey = design.starter ?? `${art?.src.length ?? 0}:${art?.colors ?? 0}:${art?.preset ?? ""}`;

  // a fresh picture goes straight onto the button; over a 3D starter or the untouched opening clicker it starts from a plain one
  const { reset } = h;
  const onNewArt = useCallback((a: Artwork) => {
    if (design.starter || design === DEFAULT_CLICKER.design) {
      reset({ name, design: { ...DEFAULT_DESIGN, bed: design.bed, colors: { ...DEFAULT_DESIGN.colors, plate: design.colors.plate } }, art: a });
    } else setArt(a);
    setView(previous => previous === "unavailable" ? previous : "3d");
  }, [design, name, reset, setArt]);

  const showClicker = () => {
    closePick();
    setSelected(null);
    setView(previous => previous === "unavailable" ? previous : "3d");
    setExploded(false);
    setSlice(false);
    if (!wide) setTab(null);
  };

  const onStarter = async (id: Starter) => {
    if (design.starter !== id) {
      if (isProStarter(id) && !(await ask(`starter:${id}`))) return false;
      reset({ name, design: starterDesign(id, design), art: null });
    }
    showClicker();
    return true;
  };

  const project: Project = { v: 1, name, design, art, locked: design.shape.lock ? locked : undefined, pro, included };
  const openProject = (item: Project) => {
    reset({ name: item.name, design: item.design, art: item.art, locked: item.locked, pro: item.pro, included: item.included });
    showClicker();
  };
  const openKit = async (item: KitProject) => {
    if (item.pro && !(await ask("clicker"))) return false;
    openProject({ ...item, included: item.pro ? undefined : proUses(item.design) });
    return true;
  };

  // keyboard + paste
  useEffect(() => {
    if (exporting) return;
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea")) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) h.redo(); else h.undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); h.redo(); }
    };
    const p = async (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (!f) return;
      setToast("Reading your pasted picture…");
      try { onNewArt(await artworkFromFile(f)); } catch { setToast("Couldn't read that picture"); }
    };
    window.addEventListener("keydown", k); window.addEventListener("paste", p);
    return () => { window.removeEventListener("keydown", k); window.removeEventListener("paste", p); };
  }, [h, onNewArt, exporting]);

  const bed = BEDS.find((b) => b.id === design.bed) ?? BEDS[0];
  const fileName = name.trim().slice(0, 100) || "clicker";
  const doExport = async (format: Format, optimize = false) => {
    if (!model || building) return;
    // Opened projects and undo can bring Pro features in without a panel, so this check covers them all.
    let needs: ProUse | undefined = proNeeds({ design, pro, included })[0];
    if (needs && access && !access.pro) {
      if (!(await ask(needs))) return;
      needs = undefined;
    }
    const id = ++exportId.current;
    setExporting({ format, phase: optimize ? "fixing" : "checking" });
    try {
      const allowed = !needs || await ask(needs);
      if (id !== exportId.current) return;
      if (!allowed) { setExporting(null); return; }
      const { issues, repair } = await checkExport(optimize);
      if (id !== exportId.current) return;
      if (issues.length) {
        setExporting({ format, phase: optimize ? "unresolved" : "blocked", issues });
        return;
      }
      if (repair) {
        reset({ name, design: repair.design, art, locked, pro, included });
        setExporting({ format, phase: "fixed", changes: repair.changes });
        return;
      }
      setExporting({ format, phase: "packing" });
      const layer = model.recipes.some(r => r.under) ? paint?.layer : undefined;
      if (host) {
        // MakerLab builds the 3MF, picks the printer and delivers the file.
        const about = { coverImage: renderCover(model, design), ...(art?.twemoji && { description: TWEMOJI_CREDIT }) };
        const done = await host.exportFile(format === "3MF"
          ? { ...about, format: "obj", fileName: `${fileName}.obj`, ...exportObj(model.parts, name), ...(layer && { printConfig: { layerHeight: String(layer) as LayerHeight } }) }
          : { ...about, format: "zip", fileName: `${fileName}-stl.zip`, buffer: await (await exportStlZip(model.parts, !!art?.twemoji)).arrayBuffer() },
          { print: format === "3MF" });
        if (id !== exportId.current) return;
        if (!done) { setExporting(null); return; }
      } else {
        const file = format === "3MF" ? await export3mf(model.parts, bed.w, bed.d, name, !!art?.twemoji, layer)
          : await exportStlZip(model.parts, !!art?.twemoji);
        if (id !== exportId.current) return;
        download(file, fileName + (format === "3MF" ? ".3mf" : "-stl.zip"));
      }
      setExporting(null);
      const ready = format === "STL" ? layer ? "STL pack ready, but STL has no colours. Use the 3MF for shades." : "STL pack ready."
        : layer ? `3MF ready. ${host ? "Slice" : "Use File → Open Project and slice"} at ${layer} mm layers to get the shades.`
        : host ? "3MF ready."
        : "3MF ready. In Bambu Studio use File → Open Project to keep the colours.";
      setToast(ready + (model.parts.some(p => p.stage === "support") ? " Remove the round support disc before fitting the switch." : ""));
    } catch (error) {
      if (id === exportId.current) setExporting({ format, phase: "error", message: error instanceof Error ? error.message : "Couldn’t verify or pack the model." });
    }
  };
  const save = async () => {
    const json = JSON.stringify(project);
    if (!host) return download(new Blob([json], { type: "application/json" }), `${fileName}.makerlab.json`);
    if (!model) return setToast("Wait for the clicker to finish building, then save again");
    try {
      const saved = await host.exportFile({
        format: "zip", fileName: `${fileName}.makerlab.zip`, coverImage: renderCover(model, design), buffer: await zipProject(json, fileName),
      }, { print: false });
      if (saved) setToast("Project saved. Use Open with the zip to carry on later.");
    } catch (error) {
      setToast(error instanceof Error ? error.message : "Couldn’t save the project");
    }
  };
  const load = () => {
    const i = document.createElement("input");
    i.type = "file"; i.accept = ".json,.zip";
    i.onchange = async () => {
      const f = i.files?.[0]; if (!f) return;
      try {
        const item = readKitItem(JSON.parse(await readProjectFile(f)), name);
        if (!item) throw new Error();
        openProject(item);
        setToast("Project opened");
      } catch { setToast("That file isn't a Clicker Labs project"); }
    };
    i.click();
  };

  const props = { d: design, set: editDesign, model, art };
  const panel = (() => {
    switch (tab) {
      case "shape": return <ShapePanel {...props} />;
      case "text": return <LetteringPanel {...props} selected={selected} onSelect={setSelected} />;
      case "shell": return <ShellPanel {...props} />;
      case "pattern": return <PatternPanel {...props} />;
      case "switch": return <SwitchPanel {...props} preview={view === "3d" ? inspection : null} onPreview={changeView}
        depth={mxDepth} onDepth={setMxDepth} mxName={mxName} onMxName={setMxName} />;
      case "charm": return <CharmPanel {...props} />;
      case "under": return <UndersidePanel {...props} />;
      case "fit": return <TolerancePanel {...props} />;
      case "filaments": return <FilamentsPanel prefs={spoolPrefs} set={setSpoolPrefs} recipes={paint && model ? model.recipes : []} sculpted={!!design.starter} building={building} />;
      case "project": return <ProjectPanel {...props} model={building ? null : model} name={name} setName={setName} onSave={save} onLoad={load} onStl={() => doExport("STL")} />;
      default: return null;
    }
  })();
  const cur = TABS.find((t) => t.id === tab);
  const openTab = (t: Tab | null) => {
    if (t === "switch" && tab !== t) {
      setMxView("cutaway");
      setMxDepth(0);
    }
    setTab(t);
  };
  const toggleTab = (t: Tab) => { endPlay(); openTab(tab === t ? null : t); };

  const seg = (on: boolean) => cx("flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-xs font-semibold transition", on ? "bg-sunk text-ink ring-1 ring-line-2" : "text-ink-2 hover:bg-sunk hover:text-ink");
  const tog = (on: boolean) => cx("flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-xs font-semibold transition", on ? "bg-accent-soft text-accent" : "text-ink-2 hover:bg-sunk hover:text-ink");
  const card = "rounded-2xl border border-line bg-panel/95 shadow-soft backdrop-blur";
  // "auto" is the dark textured build sheet, which reads well in both themes
  const plate = design.colors.plate === "auto" ? "#2b2e34" : design.colors.plate;
  const filaments = useMemo(() => model ? filamentColors(printGroups(model.parts)) : [], [model]);
  // Limited to the user's spools, the pickers offer those, plus the shades they make where shading works.
  const shaded = !!paint?.shades && !design.starter && (tab === "art" || tab === "text" || pick.length > 0 || selectedPart === "lid");
  const palette = useMemo(() => paint
    ? { filaments: paint.spools.map((s) => s.hex), names: paint.spools.map((s) => spoolPrefs.spools.find((x) => x.id === s.id)?.name ?? ""), more: shaded ? shadeCard(paint) : [] }
    : pickerPalette(filaments, art), [paint, shaded, spoolPrefs.spools, filaments, art]);
  const changeFilament = (from: string, to: string) => {
    if (building || from === to.toLowerCase()) return;
    reset({ name, locked, pro, included, ...replaceFilament(design, art, from, to) });
  };
  const lastPick = art && pick.length > 0 ? pick[pick.length - 1] : undefined;
  const pickedPartObj = lastPick && model ? model.parts.find((p) => p.key === `art-${lastPick.idx}-p${lastPick.piece}` || !!p.members?.some((m) => m.idx === lastPick.idx && m.piece === lastPick.piece)) : undefined;
  const pickedPiece = lastPick && art ? art.pieces?.[lastPick.piece] : undefined;
  const selectedPartObj = selectedPart && model ? model.parts.find((p) => p.key === selectedPart) : undefined;
  const partColorEditable = !!selectedPartObj && selectedPartObj.print && selectedPartObj.stage !== "support"
    && !selectedPartObj.key.startsWith("txt-") && !selectedPartObj.key.startsWith("halo-") && !selectedPartObj.key.startsWith("art-");
  // the colour on screen; a mixed top shows it on a face of its own
  const seen = (p: Part) => { const face = p.key === "lid" && model?.parts.find((q) => q.key === "lid-look") || p; return face.look ?? face.color; };
  const partColor = lastPick && pickedPartObj && art
    ? {
        palette, value: seen(pickedPartObj),
        onChange: (v: string) => setArt({ ...art, pieces: (art.pieces ?? []).map((e, i) => (i === lastPick.piece ? { ...e, color: v } : e)) }),
      }
    : selectedPart && selectedPartObj && partColorEditable
      ? {
          palette, value: seen(selectedPartObj),
          onChange: (v: string) => setDesign((d) => ({ ...d, partColors: { ...d.partColors, [selectedPart]: v } })),
        }
      : undefined;
  const partSize = lastPick && art
    ? {
        label: "Raise",
        value: pickedPiece?.lift ?? 0,
        min: 0,
        max: 3,
        step: 0.1,
        onChange: (v: number) => setArt({ ...art, pieces: (art.pieces ?? []).map((e, i) => (i === lastPick.piece ? { ...e, lift: v } : e)) }),
      }
    : selectedPart === "lid"
      ? (edgePicture(design)
        ? { label: "Depth", value: design.relief.edgeLid, min: 6.8, max: 10, step: 0.1, onChange: (v: number) => setDesign((d) => ({ ...d, relief: { ...d.relief, edgeLid: v } })) }
        : { label: "Height", value: design.relief.lid, min: 1, max: 8, step: 0.1, onChange: (v: number) => setDesign((d) => ({ ...d, relief: { ...d.relief, lid: v } })) })
      : selectedPart === "shell"
        ? { label: "Size", value: design.shape.size, min: 28, max: 90, step: 0.5, onChange: (v: number) => setDesign((d) => ({ ...d, shape: { ...d.shape, size: v } })) }
        : selectedPart === "charm"
          ? { label: "Ring", value: design.charm.ring, min: 3, max: 12, step: 0.1, onChange: (v: number) => setDesign((d) => ({ ...d, charm: { ...d.charm, ring: v } })) }
          : selectedPart?.startsWith("sculpt-")
            ? { label: "Scale", value: design.partSizes?.[selectedPart] ?? 1, min: 0.5, max: 1.8, step: 0.05, onChange: (v: number) => setDesign((d) => ({ ...d, partSizes: { ...d.partSizes, [selectedPart]: v } })) }
            : undefined;
  const moveText = (id: string, x: number, y: number) => setDesign((d) => ({ ...d, texts: d.texts.map((t) => (t.id === id ? { ...t, x, y } : t)) }));
  const pickText = (id: string | null) => { setSelected(id); if (id) setTab("text"); };

  const panelHead = (label: string) => (
    <header className="flex shrink-0 items-center gap-3 border-b border-line py-3 pl-[18px] pr-3">
      <h2 className="min-w-0 flex-1 truncate font-display text-[19px] font-semibold leading-tight">{label}</h2>
      <button type="button" onClick={() => setTab(null)} aria-label="Close panel" title="Close" className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-sunk hover:text-ink"><X className="size-4" /></button>
    </header>
  );
  const compactSwitch = !wide && tab === "switch" && view === "3d";
  const panelBox = cx(card, "absolute left-3 top-3 z-20 flex max-h-[calc(100%-24px)] w-[344px] flex-col overflow-hidden !bg-panel");

  return (
    <div className="flex h-full flex-col bg-bg text-ink">
      {proDialog}
      {exporting && <FitDialog state={exporting} ready={!!model && !building} close={closeExport} run={doExport} />}
      {/* top bar */}
      <header className="flex h-[60px] shrink-0 items-center gap-3 border-b border-line bg-panel px-4">
        <Logo />
        <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Project name" spellCheck={false}
          className="ml-3 hidden w-40 min-w-0 rounded-lg bg-transparent px-2.5 py-1.5 text-[14px] font-semibold text-ink outline-none transition hover:bg-sunk focus:bg-sunk md:block" />
        <div className="hidden items-center gap-0.5 border-l border-line pl-2 md:flex">
          <Btn variant="ghost" className="!px-2" onClick={h.undo} disabled={!h.canUndo} title="Undo (Ctrl+Z)"><Undo2 className="size-4" /></Btn>
          <Btn variant="ghost" className="!px-2" onClick={h.redo} disabled={!h.canRedo} title="Redo (Ctrl+Shift+Z)"><Redo2 className="size-4" /></Btn>
          <Btn variant="ghost" className="!px-2" onClick={() => { h.reset({ ...DEFAULT_CLICKER, name }); setSelected(null); }} title="Start over"><RotateCcw className="size-4" /></Btn>
        </div>
        <div className="flex-1" />
        <div className="flex rounded-full bg-sunk p-[3px]" role="group" aria-label="Theme">
          <button type="button" title="Light" aria-pressed={!dark} onClick={() => chooseTheme(false)} className={cx("grid size-7 place-items-center rounded-full transition", !dark ? "bg-panel text-ink shadow-sm" : "text-muted")}><Sun className="size-3.5" /></button>
          <button type="button" title="Dark" aria-pressed={dark} onClick={() => chooseTheme(true)} className={cx("grid size-7 place-items-center rounded-full transition", dark ? "bg-panel text-ink shadow-sm" : "text-muted")}><Moon className="size-3.5" /></button>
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
        {access?.offers.pro && !access.pro && (
          <Btn variant="outline" className="h-9 shrink-0 !gap-1.5" title="See what Pro adds" onClick={() => void ask(null)}><Crown className="size-4 text-accent" />Pro</Btn>
        )}
        <Btn variant="outline" className="h-9" onClick={load}>Open</Btn>
        <Btn variant="outline" className="h-9" onClick={save}>Save</Btn>
        <button type="button" className="export-key shrink-0 whitespace-nowrap" onClick={() => doExport("3MF")} disabled={!model || building || !!exporting || (host ? !host.ready : false)}><Download className="size-4" />Export 3MF</button>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* keycap rail, grouped by part */}
        <nav aria-label="Tools" className="scroll-thin relative z-30 flex w-[88px] shrink-0 flex-col items-center overflow-y-auto border-r border-line bg-panel pb-2 pt-2.5">
          {GROUPS.map((g, gi) => {
            // a 3D starter has its own shape
            const tools = g.tools.filter((t) => !(design.starter && t.id === "shape"));
            // clicking a text in the view opens its tool, so its group has to show too
            const open = !g.fold || advanced || tools.some((t) => t.id === tab);
            return (
              <div key={gi} className={cx("flex w-full flex-col items-center gap-2", gi > 0 && g.label && "mt-2 border-t border-line pt-2", !g.label && "mt-auto pt-2")}>
                {g.fold ? (
                  <button type="button" aria-expanded={open} onClick={() => { if (open && tools.some((t) => t.id === tab)) setTab(null); setAdvanced(!open); }}
                    className="flex items-center gap-0.5 rounded-md px-1 py-0.5 text-[11.5px] font-bold text-ink-2 hover:text-ink">
                    {g.label}<ChevronDown className={cx("size-3.5 transition-transform", open && "rotate-180")} />
                  </button>
                ) : g.label && <span className="text-[11.5px] font-bold text-muted">{g.label}</span>}
                {open && tools.map((t) => (
                  <button key={t.id} type="button" onClick={() => toggleTab(t.id)} aria-pressed={tab === t.id} title={t.title} className="tool">
                    <span className="key">
                      <span className="cap">{t.icon}</span>
                      {tab !== t.id && (t.id === "art" ? !!art : t.id === "starters" && !!design.starter) && <span className="absolute right-1 top-1 z-[2] size-2 rounded-full bg-accent ring-2 ring-[var(--cap-top)]" />}
                      {t.id === "text" && design.texts.length > 0 && <span className="absolute -right-1.5 -top-1.5 z-[2] grid h-[17px] min-w-[17px] place-items-center rounded-full bg-ink px-1 text-[10px] font-bold text-panel">{design.texts.length}</span>}
                    </span>
                    {t.label}
                  </button>
                ))}
              </div>
            );
          })}
        </nav>

      {/* everything floats over the viewport */}
      <main className="relative min-w-0 flex-1 overflow-hidden bg-viewport">
        <div className={cx("absolute inset-0", compactSwitch && "!bottom-[45%]")}>
        {view !== "unavailable" && (
          <Viewport3D active={view === "3d"} onUnavailable={onUnavailable}
            model={model} selected={selected} onSelect={pickText} selectedPart={selectedPart}
            onPartSelect={(k) => { setSelectedPart(k); if (k) { setPicked([]); setMulti(false); } }} partColor={partColor} partSize={partSize} picked={pick} onPick={onPick} animKey={animKey} building={building}
            starter={design.starter} glow={design.starter === "ghost" && design.sculpt.glow} focus={tab} inset={tab && wide ? 356 : 0} onOpen={(t) => openTab(t as Tab)} play={play} onPlayEnd={endPlay}
            onMoveText={(id, dx, dy) => setDesign((d) => ({ ...d, texts: d.texts.map((t) => (t.id === id ? { ...t, x: Math.round((t.x + dx) * 10) / 10, y: Math.round((t.y + dy) * 10) / 10 } : t)) }))}
            mxName={mxName} onMxName={setMxName}
            opts={{ hand: inHand, exploded: split, slice: cut, isolated: inspection === "isolated", depth: inspection && !split ? mxDepth : 0, bed, plate, dark }} />
        )}
        {view !== "3d" && (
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

        <PaletteContext value={palette}>
        {/* floating panel */}
        {cur && tab !== "art" && (
          <section key={tab} className={cx(panelBox, "pop-in", compactSwitch && "!top-auto bottom-2 !max-h-[44%] !w-[calc(100%-24px)]")}>
            {panelHead(cur.title ?? cur.label)}
            <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">{panel}</div>
          </section>
        )}
        {/* these two stay mounted: a trace keeps running and the gallery keeps its place when they are closed */}
        <section className={cx(panelBox, tab !== "starters" && "hidden")}>
          {panelHead("Starters")}
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
            <StartersPanel open={tab === "starters"} model={model} building={building} set={editDesign} project={project}
              onProject={openKit} onStarter={onStarter} onCustomise={() => setTab("art")} recoloured={!!paint} />
          </div>
        </section>
        <section className={cx(panelBox, tab !== "art" && "hidden")}>
          {panelHead("Custom")}
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
            <ArtworkPanel model={model} building={building} set={editDesign} project={project} setArt={setArt} onNewArt={onNewArt}
              onPickPieces={() => { setPicked([]); setMulti(true); }} />
          </div>
        </section>

        {!play && <>
        {/* view controls */}
        <div className={cx(card, "absolute right-3 top-3 z-10 flex items-center gap-0.5 p-1")}>
          <button type="button" className={seg(view !== "3d")} onClick={() => { if (view === "3d") setView("2d"); }}><Square className="size-3.5" /><span className="sr-only sm:not-sr-only">Flat</span></button>
          <button type="button" className={seg(view === "3d")} onClick={() => setView("3d")}><Box className="size-3.5" /><span className="sr-only sm:not-sr-only">3D</span></button>
          {view === "3d" && (
            <>
              <span className="mx-1 h-5 w-px bg-line" />
              <button type="button" aria-pressed={split} title={split ? "Put the parts back together" : "Pull the parts apart"} className={tog(split)} onClick={() => { setMxView(null); setExploded(!split); setSlice(inspection ? false : cut); }}><UnfoldVertical className="size-3.5" /><span className="sr-only sm:not-sr-only">Explode</span></button>
              <button type="button" aria-pressed={cut} title="Cut it in half to see inside" className={tog(cut)} onClick={() => { setMxView(null); setSlice(!cut); setExploded(inspection ? false : split); }}><Scissors className="size-3.5" /><span className="sr-only sm:not-sr-only">Slice</span></button>
              <button type="button" aria-pressed={inHand} title="See its real size on a hand" className={tog(inHand)} onClick={toggleHand}><Hand className="size-3.5" /><span className="sr-only sm:not-sr-only">Scale</span></button>
            </>
          )}
          <span className="mx-1 h-5 w-px bg-line" />
          <button type="button" title="Press your clicker" disabled={!model || building} className="export-key sm" onClick={startPlay}><Play className="size-3.5 fill-current" />Play</button>
        </div>

        {/* status */}
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 flex w-max max-w-[calc(100%-24px)] -translate-x-1/2 flex-col items-center gap-2">
          {inHand && view === "3d" && !compactSwitch && (
            <div className={cx(card, "px-3.5 py-2 text-center text-xs font-semibold text-ink-2")}>
              Average adult hand, {HAND_LENGTH / 10} cm long
              <span className="pointer-events-auto ml-2 text-[10px] font-medium text-muted">
                <a className="underline" href={HAND_CREDIT.source} target="_blank" rel="noreferrer">Model</a> by {HAND_CREDIT.author} · <a className="underline" href={HAND_CREDIT.license} target="_blank" rel="noreferrer">CC BY 4.0</a>
              </span>
            </div>
          )}
          {compactSwitch ? null : inspection === "isolated" && view === "3d" ? (
            <span className={cx(card, "px-3.5 py-2 text-xs font-semibold text-ink-2")}>Cherry MX {mxName} · 15.65 × 16.95 × 18.05 mm</span>
          ) : model && (
            <div className={cx(card, "flex items-center gap-3 px-3.5 py-2 text-xs font-semibold text-ink-2")}>
              <span className="tabular-nums">{model.dims.w.toFixed(1)} × {model.dims.d.toFixed(1)} × {model.dims.top.toFixed(1)} mm</span>
              <span className="h-3 w-px bg-line" />
              <span>{filaments.length} {filaments.length === 1 ? "colour" : "colours"}</span>
            </div>
          )}
        </div>
        {art && (pick.length > 0 || multi) && (
          <div className="absolute right-3 top-[60px] z-30">
            <ColourPop art={art} picked={pick} setArt={setArt} multi={multi} setMulti={setMulti} onClose={closePick} />
          </div>
        )}
        <div className="pointer-events-none absolute bottom-3 right-3 z-10 flex w-[232px] flex-col items-stretch gap-2">
          {view === "unavailable" && (
            <div role="status" className={cx(card, "pointer-events-auto p-3 text-xs text-ink-2")}>
              WebGL is unavailable. You can keep editing in Flat view.
              <button type="button" className="mt-2 block font-bold text-accent" onClick={() => setView("3d")}>Retry 3D</button>
            </div>
          )}
          {modelError && <div role="alert" className="rounded-xl bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-900">{modelError}</div>}
          {!inspection && model && model.notes.map((w) => (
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
          {!inspection && filaments.length > 0 && (
            <div className={cx(card, "pointer-events-auto hidden px-3 pb-3 pt-2.5 lg:block")}>
              <div className="mb-2 flex items-center justify-between text-xs font-semibold text-muted">
                Load these filaments <Paintbrush className="size-3.5" />
              </div>
              <div className="scroll-thin grid max-h-[calc(100dvh-180px)] grid-cols-4 gap-x-1.5 gap-y-2 overflow-y-auto py-1">
                {filaments.map((c, i) => paint ? (
                  <button key={c} type="button" onClick={() => setTab("filaments")} title={spoolPrefs.spools.find((s) => s.hex === c)?.name || c}
                    className="group flex w-full min-w-0 flex-col items-center gap-1 rounded-lg text-[10.5px] font-semibold text-muted hover:text-accent">
                    <span className="spool transition group-hover:scale-105" style={{ "--c": c } as React.CSSProperties} />
                    <span className="max-w-full truncate">{spoolPrefs.spools.find((s) => s.hex === c)?.name || i + 1}</span>
                  </button>
                ) : (
                  <ColorPick key={c} spool={i + 1} value={c} disabled={building} onChange={to => changeFilament(c, to)} />
                ))}
              </div>
              <div className="mt-2 border-t border-line pt-2.5"><Toggle label="Only my filaments" checked={spoolPrefs.on} onChange={useMine} /></div>
            </div>
          )}
        </div>
        </>}
        </PaletteContext>
        {toast && <div className="pop-in absolute left-1/2 top-16 z-30 -translate-x-1/2 w-max max-w-[min(560px,calc(100%-24px))] rounded-2xl bg-ink px-4 py-2 text-center text-xs font-semibold text-panel shadow-soft">{toast}</div>}
      </main>
      </div>
    </div>
  );
}
