"use client";
import Image from "next/image";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowRight, Check, ChevronLeft } from "lucide-react";
import type { Model } from "@/lib/build";
import { asset } from "@/lib/assets";
import { isProStarter } from "@/lib/pro";
import type { KitProject, Project } from "@/lib/starterKits";
import { flowerPreset, isFlower, cactusPreset, STARTERS, STARTER_GROUPS, type Starter } from "@/lib/starters";
import { StarterPanel, type SetD } from "./panels";
import { ProBadge } from "./Pro";
import StarterKit, { type Gallery } from "./StarterKit";
import { Btn, cx } from "./ui";

const previewStyle = (id: Starter) => ({ "--preview-bg": STARTERS[id].background } as CSSProperties);

/** Ready-made clickers to start from, and the settings of the 3D one that is open. */
export default function StartersPanel({ open, model, building, set, project, onProject, onStarter, onCustomise, recoloured }: {
  /** The panel stays mounted while it is closed, so the gallery keeps its place. */
  open: boolean;
  model: Model | null;
  building: boolean;
  set: SetD;
  project: Project;
  /** Both resolve false if the clicker wasn't opened. */
  onProject: (project: KitProject) => Promise<boolean>;
  onStarter: (id: Starter) => Promise<boolean>;
  /** picture clickers are changed in the Custom panel */
  onCustomise: () => void;
  /** the model is recoloured to the user's filaments */
  recoloured?: boolean;
}) {
  const { design } = project, { starter } = design;
  const [gallery, setGallery] = useState<Gallery>("models");
  const [browsing, setBrowsing] = useState(!starter);
  /** the picture clicker opened from the gallery */
  const [picked, setPicked] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);

  // Opening the panel goes to the settings when a 3D clicker is open, and to the gallery otherwise.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) { setBrowsing(!starter); setPicked(null); }
  }
  const editing = !!starter && !browsing;
  useEffect(() => { root.current?.parentElement?.scrollTo(0, 0); }, [editing, gallery]);

  if (editing) return (
    <div ref={root}>
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-panel px-3 py-2">
        <Btn variant="ghost" className="!gap-1 !px-2" onClick={() => setBrowsing(true)}><ChevronLeft className="size-4" />All starters</Btn>
        <span className="min-w-0 flex-1 truncate text-right text-[13.5px] font-bold">{STARTERS[starter].name}</span>
        <Image src={asset(starter === "cactus" ? cactusPreset(design.sculpt.cactus, design.sculpt.playful).image
          : isFlower(starter) ? flowerPreset(starter, design.sculpt.flowerLook).image : `/starters/${starter}.png`)} width={43} height={36} unoptimized alt=""
          className="shrink-0 rounded-lg bg-(--preview-bg) dark:bg-transparent" style={previewStyle(starter)} />
      </div>
      <StarterPanel d={design} set={set} model={model} />
    </div>
  );

  const name = starter ? STARTERS[starter].name : picked;
  return (
    <div ref={root}>
      <div className="space-y-4 px-4 py-4">
        <StarterKit model={building ? null : model} gallery={gallery} setGallery={setGallery} project={project} recoloured={recoloured}
          onProject={async (item) => { if (await onProject(item)) setPicked(item.name); }} />
        {gallery === "models" && STARTER_GROUPS.map(({ heading, ids }) => (
          <section key={heading} aria-label={heading} className="space-y-2">
            <h3 className="text-[13px] font-bold">{heading}</h3>
            <div className="grid grid-cols-2 gap-2">
              {ids.map((id) => (
                <button key={id} type="button" aria-pressed={starter === id} onClick={async () => { if (await onStarter(id)) setBrowsing(false); }}
                  className={cx("group relative overflow-hidden rounded-2xl border-2 text-[12px] font-bold transition",
                    starter === id ? "border-accent bg-accent-soft text-accent"
                      : "border-line hover:border-line-2 dark:border-transparent dark:bg-sunk dark:text-ink-2 dark:hover:bg-line")}>
                  <span className="grid place-items-center bg-(--preview-bg) py-1.5 dark:bg-transparent" style={previewStyle(id)}>
                    <Image src={asset(`/starters/${id}.png`)} width={108} height={90} unoptimized alt=""
                      className="drop-shadow-[0_5px_4px_#57273826] transition-transform group-hover:scale-105" />
                  </span>
                  <span className="block py-1.5">{STARTERS[id].name}</span>
                  {isProStarter(id) && <ProBadge className="absolute left-1.5 top-1.5" />}
                  {starter === id && <Check className="absolute right-1.5 top-1.5 size-5 rounded-full bg-accent p-1 text-white" />}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      {name && (
        <div className="sticky bottom-0 z-10 border-t border-line bg-panel p-3">
          <Btn variant="primary" className="w-full" onClick={starter ? () => setBrowsing(false) : onCustomise}>
            <span className="truncate">Customise {name}</span><ArrowRight className="size-4 shrink-0" />
          </Btn>
        </div>
      )}
    </div>
  );
}
