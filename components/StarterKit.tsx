"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { Box, ChevronDown, Loader2, Plus, Trash2 } from "lucide-react";
import { KIT_CATEGORIES, type KitCategory, type KitItem, type KitProject, type Project } from "@/lib/starterKits";
import { asset, canAuthor, loadPack, MAKERLAB_BUILD } from "@/lib/assets";
import { createPreviewRenderer } from "@/lib/clickerPreview";
import type { Model } from "@/lib/build";
import { useModel } from "./useModel";
import { STARTERS } from "@/lib/starters";
import { ProBadge, ProTag } from "./Pro";
import { Btn, Note, Segmented, cx } from "./ui";

export type Gallery = "models" | "kit";
type Props = {
  gallery: Gallery;
  setGallery: (gallery: Gallery) => void;
  model: Model | null;
  project: Project;
  onProject: (project: KitProject) => void;
};

const categoryOf = (item: KitItem): KitCategory => item.category ?? "Others";

const endpoint = "/api/starter-kits";

// Older starters and ordinary Save downloads have no embedded thumbnail.
// Keep one worker for the queue, independent of the model being edited.
function PreviewBuilder({ project, onBuilt }: {
  project: Project;
  onBuilt: (project: Project, model: Model | null) => void;
}) {
  const { model, building } = useModel(project.design, project.art, project.locked ?? null, () => {});
  useEffect(() => {
    if (building) return;
    const frame = requestAnimationFrame(() => {
      onBuilt(project, model);
      model?.parts.forEach(part => part.geo.dispose());
    });
    return () => cancelAnimationFrame(frame);
  }, [project, onBuilt, building, model]);
  return null;
}

const GALLERIES: { id: Gallery; label: string; image: string }[] = [
  { id: "models", label: "3D clickers", image: "/starters/burger.webp" },
  { id: "kit", label: "Picture clickers", image: "/options/type-fitted.webp" },
];

/** One switch with a small picture of each kind. The filled thumb slides to the kind on show. */
function GalleryToggle({ value, onChange }: { value: Gallery; onChange: (gallery: Gallery) => void }) {
  return (
    <div role="group" aria-label="Kind of clicker" className="relative grid grid-cols-2 rounded-2xl bg-sunk p-1">
      <span aria-hidden className="absolute rounded-xl bg-accent shadow-soft transition motion-reduce:transition-none"
        style={{ inset: 4, right: "50%", transform: value === "kit" ? "translateX(100%)" : undefined }} />
      {GALLERIES.map(({ id, label, image }) => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
          className={cx("relative flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-1.5 text-[12.5px] font-bold transition-colors",
            value === id ? "text-white" : "text-ink-2 hover:text-ink")}>
          <Image src={asset(image)} alt="" width={36} height={30} unoptimized className="h-[30px] w-9 shrink-0 object-contain" />
          {label}
        </button>
      ))}
    </div>
  );
}

export default function StarterKit({ gallery, setGallery, model, project, onProject }: Props) {
  const editable = canAuthor();
  const [items, setItems] = useState<KitItem[] | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [added, setAdded] = useState("");
  const [adding, setAdding] = useState(false);
  const [filter, setFilter] = useState<KitCategory | null>(null);
  const [addTo, setAddTo] = useState<KitCategory>("Others");
  const [addAs, setAddAs] = useState<"free" | "pro">("free");
  const renderer = useRef<ReturnType<typeof createPreviewRenderer> | null>(null);
  useEffect(() => () => {
    renderer.current?.dispose();
    renderer.current = null;
  }, []);

  const render = useCallback((item: Project, built: Model | null) => {
    if (!built) return "";
    try {
      renderer.current ??= createPreviewRenderer();
      return renderer.current.render(built, item.design);
    } catch {
      // A WebGL failure should never prevent opening or saving the design.
      return "";
    }
  }, []);

  const onBuilt = useCallback((item: Project, built: Model | null) => {
    const preview = render(item, built);
    setItems(list => list?.map(entry => entry === item ? { ...entry, preview } : entry) ?? null);
  }, [render]);
  const next = items?.find(item => item.preview === undefined);

  useEffect(() => {
    if (gallery === "models") return;
    const controller = new AbortController();
    const list: Promise<KitItem[]> = MAKERLAB_BUILD ? loadPack("kit", controller.signal)
      : fetch(endpoint, { signal: controller.signal, cache: "no-store" }).then(response => {
        if (!response.ok) throw new Error();
        return response.json();
      });
    list
      .then((data: KitItem[]) => {
        if (controller.signal.aborted) return;
        const index = data.findIndex(item => item.id === added);
        if (index > 0) data.unshift(...data.splice(index, 1));
        setItems(data);
        setError("");
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Couldn’t load the starter kit. Reopen Starters to try again.");
      });
    return () => controller.abort();
  }, [gallery, added]);

  const add = async () => {
    setPending(true);
    setError("");
    const { design, art } = project;
    const fallback = design.starter ? STARTERS[design.starter].name : art?.name;
    const name = project.name.trim();
    try {
      const response = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...project, pro: addAs === "pro" || undefined, included: undefined, category: addTo, preview: render(project, model), name: !name || name === "my-clicker" ? fallback || "my-clicker" : name }),
      });
      if (!response.ok) throw new Error();
      setItems(null);
      setAdded((await response.json()).id);
      setFilter(addTo);
      setGallery("kit");
    } catch {
      setError("Couldn’t save this clicker to the starter kit.");
    } finally {
      setPending(false);
    }
  };

  const remove = async (item: KitItem) => {
    if (!window.confirm(`Delete “${item.name}” from the starter kit? This removes ${item.id} from the project folder.`)) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(`${endpoint}?id=${encodeURIComponent(item.id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error();
      setItems(current => current?.filter(i => i.id !== item.id) ?? null);
    } catch {
      setError("Couldn’t delete this starter. Reopen Starters to refresh the list.");
    } finally {
      setPending(false);
    }
  };

  const setPro = async (item: KitItem, pro: boolean) => {
    setPending(true);
    setError("");
    try {
      const response = await fetch(`${endpoint}?id=${encodeURIComponent(item.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pro }),
      });
      if (!response.ok) throw new Error();
      setItems(current => current?.map(i => i.id === item.id ? { ...i, pro: pro || undefined } : i) ?? null);
    } catch {
      setError("Couldn’t change this starter. Reopen Starters to refresh the list.");
    } finally {
      setPending(false);
    }
  };

  const groups = KIT_CATEGORIES
    .map(category => ({ category, items: items?.filter(item => categoryOf(item) === category) ?? [] }))
    .filter(group => group.items.length);
  // Deleting the last clicker of a category goes back to showing them all.
  const shown = groups.find(group => group.category === filter);

  const card = (item: KitItem) => {
    const src = item.preview;
    return (
      <div key={item.id} className="relative min-w-0">
        <button type="button" title={item.name} onClick={() => onProject(item)}
          className="group block w-full rounded-2xl bg-sunk p-2 text-[11px] font-semibold text-ink-2 transition hover:bg-line">
          <span className="mb-1 grid h-28 place-items-center">
            {src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={src} alt="" className="h-full min-h-0 w-full object-contain drop-shadow-[0_5px_4px_#57273838] transition-transform group-hover:scale-105" />
            ) : src === undefined ? (
              <Loader2 aria-label="Rendering preview" className="size-5 animate-spin text-muted" />
            ) : <Box aria-label="Preview unavailable" className="size-8 text-muted" />}
          </span>
          <span className="block truncate">{item.name}</span>
        </button>
        {editable ? (
          <button type="button" aria-pressed={!!item.pro} aria-label={`${item.name} is a Pro clicker`} onClick={() => setPro(item, !item.pro)}
            title={item.pro ? "Pro. Click to make it free." : "Free. Click to make it Pro."} className="absolute left-1.5 top-1.5">
            {item.pro ? <ProTag /> : <span className="block rounded-full bg-panel px-1.5 py-0.5 text-[10px] font-bold leading-none text-ink-2 shadow-sm">Free</span>}
          </button>
        ) : item.pro && <ProBadge className="absolute left-1.5 top-1.5" />}
        {editable && (
          <button type="button" title={`Delete ${item.name}`} aria-label={`Delete ${item.name}`} onClick={() => remove(item)}
            className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-panel text-ink-2 shadow-sm hover:bg-accent hover:text-white">
            <Trash2 className="size-3.5" />
          </button>
        )}
      </div>
    );
  };

  return (
    <fieldset className="min-w-0 space-y-3" disabled={pending}>
      {next && <PreviewBuilder project={next} onBuilt={onBuilt} />}
      <GalleryToggle value={gallery} onChange={next => {
        if (next === gallery) return;
        setItems(null);
        setError("");
        setGallery(next);
      }} />
      {editable && (
        <div className="rounded-xl border border-dashed border-line-2 px-3">
          <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)} className="flex w-full items-center gap-2 py-2 text-left text-xs font-semibold text-ink-2 hover:text-ink">
            <Plus className="size-3.5" /><span className="flex-1">Add this clicker to the starter kit</span>
            <ChevronDown className={cx("size-3.5 transition-transform", adding && "rotate-180")} />
          </button>
          {adding && (
            <div className="space-y-2 pb-3">
              <label className="flex items-center gap-2 text-xs font-semibold text-ink-2">
                Category
                <select value={addTo} onChange={e => setAddTo(e.target.value as KitCategory)}
                  className="h-9 min-w-0 flex-1 rounded-xl border border-line bg-panel px-2 text-xs text-ink outline-none focus:border-accent">
                  {KIT_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                </select>
              </label>
              <Segmented size="sm" value={addAs} onChange={setAddAs} options={[{ id: "free", label: "Free for everyone" }, { id: "pro", label: "Pro only" }]} />
              <Btn variant="outline" className="w-full text-accent" onClick={add} disabled={!model}>
                {pending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                Add to starter kit
              </Btn>
            </div>
          )}
        </div>
      )}
      {error && <Note tone="warn">{error}</Note>}
      <p className="text-xs text-ink-2">Pick one to start from. It replaces your design, and you can undo it.</p>
      {gallery !== "models" && (
        <>
          {!items && !error && <p role="status" className="text-xs text-muted">Loading starters…</p>}
          {items?.length === 0 && <p className="text-xs text-ink-2">No saved clickers yet.</p>}
          {groups.length > 1 && (
            <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-1.5">
              {[null, ...groups.map(group => group.category)].map(category => {
                const active = category === (shown?.category ?? null);
                return (
                  <button key={category ?? "all"} type="button" aria-pressed={active} onClick={() => setFilter(category)}
                    className={cx("rounded-full px-2.5 py-1 text-[11px] font-semibold transition",
                      active ? "bg-accent-soft text-accent" : "bg-sunk text-ink-2 hover:bg-line")}>
                    {category ?? "All"}
                  </button>
                );
              })}
            </div>
          )}
          {(shown ? [shown] : groups).map(group => (
            <section key={group.category} aria-label={group.category} className="space-y-2">
              <h4 className="flex items-baseline gap-1.5 text-xs font-bold text-ink">
                {group.category} <span className="font-semibold tabular-nums text-muted">{group.items.length}</span>
              </h4>
              <div className="grid grid-cols-2 gap-2">{group.items.map(card)}</div>
            </section>
          ))}
        </>
      )}
    </fieldset>
  );
}
