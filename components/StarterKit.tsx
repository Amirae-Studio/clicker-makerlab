"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Box, Loader2, Plus, Trash2 } from "lucide-react";
import { KIT_CATEGORIES, type KitCategory, type KitItem, type Project, type Sticker } from "@/lib/starterKits";
import { createPreviewRenderer } from "@/lib/clickerPreview";
import type { Model } from "@/lib/build";
import { useModel } from "./useModel";
import { STARTERS } from "@/lib/starters";
import { Btn, Note, Segmented, cx } from "./ui";

export type Gallery = "models" | "stickers" | "kit";
type Props = {
  gallery: Gallery;
  setGallery: (gallery: Gallery) => void;
  model: Model | null;
  project: Project;
  onProject: (project: Project) => void;
  onSticker: (sticker: Sticker) => void;
  /** the model on screen is recoloured to the user's filaments, so it can't be the shared thumbnail */
  recoloured?: boolean;
};

const categoryOf = (item: KitItem): KitCategory => "category" in item && item.category || "Others";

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

export default function StarterKit({ gallery, setGallery, model, project, onProject, onSticker, recoloured }: Props) {
  const editable = process.env.NODE_ENV === "development" && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const [items, setItems] = useState<KitItem[] | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [added, setAdded] = useState("");
  const [filter, setFilter] = useState<KitCategory | null>(null);
  const [addTo, setAddTo] = useState<KitCategory>("Others");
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
  const next = items?.find(item => "design" in item && item.preview === undefined);

  useEffect(() => {
    if (gallery === "models") return;
    const controller = new AbortController();
    fetch(`${endpoint}?gallery=${gallery}`, { signal: controller.signal, cache: "no-store" })
      .then(response => {
        if (!response.ok) throw new Error();
        return response.json();
      })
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
        body: JSON.stringify({ ...project, category: addTo, preview: recoloured ? undefined : render(project, model), name: !name || name === "my-clicker" ? fallback || "my-clicker" : name }),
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

  const stickers = gallery === "stickers";
  const groups = KIT_CATEGORIES
    .map(category => ({ category, items: items?.filter(item => categoryOf(item) === category) ?? [] }))
    .filter(group => group.items.length);
  // Deleting the last clicker of a category goes back to showing them all.
  const shown = groups.find(group => group.category === filter);

  const card = (item: KitItem) => {
    const src = "svg" in item ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(item.svg) : item.preview;
    return (
      <div key={item.id} className="relative min-w-0">
        <button type="button" title={item.name} onClick={() => "svg" in item ? onSticker(item) : onProject(item)}
          className="group block w-full rounded-2xl bg-sunk p-2 text-[11px] font-semibold text-ink-2 transition hover:bg-line">
          <span className={cx("mb-1 grid place-items-center", stickers ? "h-14" : "h-28")}>
            {src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={src} alt="" className={cx("h-full min-h-0 w-full object-contain transition-transform group-hover:scale-105", !stickers && "drop-shadow-[0_5px_4px_#57273838]")} />
            ) : src === undefined ? (
              <Loader2 aria-label="Rendering preview" className="size-5 animate-spin text-muted" />
            ) : <Box aria-label="Preview unavailable" className="size-8 text-muted" />}
          </span>
          <span className="block truncate">{item.name}</span>
        </button>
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
      {next && "design" in next && <PreviewBuilder project={next} onBuilt={onBuilt} />}
      <Segmented<Gallery> size="sm" value={gallery} onChange={next => {
        if (next === gallery) return;
        setItems(null);
        setError("");
        setGallery(next);
      }} options={[
        { id: "models", label: "3D clickers" },
        { id: "stickers", label: "Stickers" },
        { id: "kit", label: "Starter kit" },
      ]} />
      {editable && (
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-xs font-semibold text-ink-2">
            Category
            <select value={addTo} onChange={e => setAddTo(e.target.value as KitCategory)}
              className="h-9 min-w-0 flex-1 rounded-xl border border-line bg-panel px-2 text-xs text-ink outline-none focus:border-accent">
              {KIT_CATEGORIES.map(c => <option key={c}>{c}</option>)}
            </select>
          </label>
          <Btn variant="outline" className="w-full text-accent" onClick={add} disabled={!model}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
            Add to starter kit
          </Btn>
        </div>
      )}
      {error && <Note tone="warn">{error}</Note>}
      {gallery !== "models" && (
        <>
          {!items && !error && <p role="status" className="text-xs text-muted">Loading starters…</p>}
          {items?.length === 0 && <p className="text-xs text-ink-2">{stickers ? "No stickers yet." : "No saved clickers yet."}</p>}
          {!!items?.length && !stickers && (
            <p className="text-xs text-ink-2">Choose a saved clicker to replace this design. You can undo the change.</p>
          )}
          {stickers ? <div className="grid grid-cols-3 gap-2">{items?.map(card)}</div> : (
            <>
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
        </>
      )}
    </fieldset>
  );
}
