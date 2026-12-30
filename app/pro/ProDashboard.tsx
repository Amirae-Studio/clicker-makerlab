"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Box, Crown, Loader2 } from "lucide-react";
import { TexturePreview } from "@/components/panels";
import { ProTag } from "@/components/Pro";
import { Btn, Note, cx } from "@/components/ui";
import { PRO_CONFIG, PRO_FEATURES, type ProConfig, type ProFeature } from "@/lib/pro";
import { TEXTURES } from "@/lib/shell";
import { KIT_CATEGORIES, type KitItem } from "@/lib/starterKits";
import { STARTERS, STARTER_GROUPS } from "@/lib/starters";

type Kind = keyof ProConfig["free"];
const PATTERNS = TEXTURES.filter(t => t.id !== "smooth");
const STARTER_IDS = STARTER_GROUPS.flatMap(g => [...g.ids]);
const FEATURES = Object.keys(PRO_FEATURES) as ProFeature[];

async function patch(url: string, body: object) {
  const response = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error();
}

function Group({ title, hint, pro, total, onAll, children }: {
  title: string; hint: string; pro: number; total: number; onAll?: (pro: boolean) => void; children: ReactNode;
}) {
  return (
    <section aria-label={title} className="rounded-2xl border border-line bg-panel p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-semibold">{title}</h2>
          <p className="text-xs text-ink-2">{hint}</p>
        </div>
        <span className="text-xs font-semibold tabular-nums text-ink-2">{pro} of {total} Pro</span>
        {onAll && <Btn variant="outline" disabled={pro === total} onClick={() => onAll(true)}>All Pro</Btn>}
        {onAll && <Btn variant="outline" disabled={!pro} onClick={() => onAll(false)}>All free</Btn>}
      </div>
      {children}
    </section>
  );
}

/** A click anywhere on the card moves it between Free and Pro. */
function Card({ name, pro, onChange, children }: { name: string; pro: boolean; onChange: (pro: boolean) => void; children: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={pro} aria-label={`${name} is Pro`} title={pro ? "Pro. Click to make it free." : "Free. Click to make it Pro."} onClick={() => onChange(!pro)}
      className={cx("flex min-w-0 flex-col overflow-hidden rounded-2xl border-2 text-left transition", pro ? "border-accent bg-accent-soft" : "border-line bg-panel hover:border-line-2")}>
      <span className="grid w-full flex-1 place-items-center p-2">{children}</span>
      <span className="flex w-full items-center gap-2 px-2.5 pb-2">
        <span className="min-w-0 flex-1 truncate text-xs font-bold">{name}</span>
        {pro ? <ProTag /> : <span className="rounded-full bg-sunk px-1.5 py-0.5 text-[10px] font-bold leading-none text-ink-2">Free</span>}
      </span>
    </button>
  );
}

const grid = { display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fill, minmax(132px, 1fr))" };

/** Chooses what is Pro. It writes lib/pro.json and the starter kit files, so commit those to keep a change. */
export default function ProDashboard() {
  const [free, setFree] = useState(PRO_CONFIG.free);
  const [kit, setKit] = useState<KitItem[] | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState("");
  // One change at a time, in the order they were clicked.
  const queue = useRef(Promise.resolve()), waiting = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/starter-kits", { signal: controller.signal, cache: "no-store" })
      .then(r => { if (!r.ok) throw new Error(); return r.json(); })
      .then(setKit)
      .catch(() => { if (!controller.signal.aborted) setError("Couldn’t load the picture clickers. Reload the page to try again."); });
    return () => controller.abort();
  }, []);

  const save = useCallback((send: () => Promise<void>, undo: () => void) => {
    waiting.current++;
    setStatus("saving");
    setError("");
    queue.current = queue.current.then(send).catch(() => {
      undo();
      setError("Couldn’t save that change, so it was put back. Check that the local server is running.");
    }).then(() => { if (!--waiting.current) setStatus("saved"); });
  }, []);

  const change = (kind: Kind, ids: string[], pro: boolean) => {
    const changed = ids.filter(id => free[kind].includes(id) === pro);
    const move = (to: boolean) => setFree(f => ({ ...f, [kind]: [...f[kind].filter(id => !changed.includes(id)), ...(to ? [] : changed)] }));
    move(pro);
    save(() => patch("/api/pro", { kind, ids: changed, pro }), () => move(!pro));
  };
  const changeKit = (items: KitItem[], pro: boolean) => {
    for (const { id } of items.filter(i => !!i.pro !== pro)) {
      const move = (to: boolean) => setKit(list => list?.map(i => (i.id === id ? { ...i, pro: to || undefined } : i)) ?? null);
      move(pro);
      save(() => patch(`/api/starter-kits?id=${encodeURIComponent(id)}`, { pro }), () => move(!pro));
    }
  };
  const isPro = (kind: Kind, id: string) => !free[kind].includes(id);
  const count = (kind: Kind, ids: readonly string[]) => ids.filter(id => isPro(kind, id)).length;
  const categories = KIT_CATEGORIES.map(category => ({ category, items: kit?.filter(i => (i.category ?? "Others") === category) ?? [] })).filter(g => g.items.length);

  return (
    <div className="h-full overflow-y-auto bg-bg text-ink">
      <header className="sticky top-0 z-10 border-b border-line bg-panel px-4 py-3">
        <div className="mx-auto flex max-w-5xl items-center gap-3">
          <Crown aria-hidden className="size-6 shrink-0 text-accent" />
          <h1 className="min-w-0 flex-1 truncate font-display text-xl font-semibold">Pro dashboard</h1>
          <span role="status" className="flex items-center gap-1.5 text-xs font-semibold text-ink-2">
            {status === "saving" && <><Loader2 className="size-3.5 animate-spin" />Saving…</>}
            {status === "saved" && !error && "Saved"}
          </span>
          {/* A full load, so the studio starts with the new choices. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="flex items-center gap-1.5 rounded-lg bg-sunk px-3 py-1.5 text-xs font-semibold hover:bg-line"><ArrowLeft className="size-3.5" />Studio</a>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-5">
        <p className="text-sm text-ink-2">Click a card to move it between Free and Pro. This page exists only on your computer. Changes reach users with your next release, so commit the changed files and build again.</p>
        {error && <div role="alert"><Note tone="warn">{error}</Note></div>}

        <Group title="Underside" hint="What people can add to the bottom of a clicker." pro={count("features", FEATURES)} total={FEATURES.length}>
          <div className="grid grid-cols-2 gap-2">
            {FEATURES.map(id => (
              <Card key={id} name={PRO_FEATURES[id].label} pro={isPro("features", id)} onChange={pro => change("features", [id], pro)}>
                <span className="w-full text-xs text-ink-2">{PRO_FEATURES[id].hint}</span>
              </Card>
            ))}
          </div>
        </Group>

        <Group title="3D clickers" hint="The sculpted clickers in Starters." pro={count("starters", STARTER_IDS)} total={STARTER_IDS.length} onAll={pro => change("starters", STARTER_IDS, pro)}>
          <div className="space-y-4">
            {STARTER_GROUPS.map(({ heading, ids }) => (
              <div key={heading} className="space-y-2">
                <h3 className="text-[13px] font-bold">{heading}</h3>
                <div style={grid}>
                  {ids.map(id => (
                    <Card key={id} name={STARTERS[id].name} pro={isPro("starters", id)} onChange={pro => change("starters", [id], pro)}>
                      <Image src={`/starters/${id}.webp`} width={96} height={80} unoptimized alt="" />
                    </Card>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Group>

        <Group title="Wall patterns" hint="Smooth is always free, because every design starts from it." pro={count("textures", PATTERNS.map(t => t.id))} total={PATTERNS.length} onAll={pro => change("textures", PATTERNS.map(t => t.id), pro)}>
          <div style={grid}>
            {PATTERNS.map(({ id, label }) => (
              <Card key={id} name={label} pro={isPro("textures", id)} onChange={pro => change("textures", [id], pro)}><TexturePreview id={id} /></Card>
            ))}
          </div>
        </Group>

        <Group title="Picture clickers" hint="The ready-made clickers in the starter kit." pro={kit?.filter(i => i.pro).length ?? 0} total={kit?.length ?? 0} onAll={kit ? pro => changeKit(kit, pro) : undefined}>
          {!kit && !error && <p className="flex items-center gap-2 text-xs text-ink-2"><Loader2 className="size-4 animate-spin" />Loading…</p>}
          <div className="space-y-4">
            {categories.map(({ category, items }) => (
              <div key={category} className="space-y-2">
                <h3 className="text-[13px] font-bold">{category}</h3>
                <div style={grid}>
                  {items.map(item => (
                    <Card key={item.id} name={item.name} pro={!!item.pro} onChange={pro => changeKit([item], pro)}>
                      {item.preview
                        // eslint-disable-next-line @next/next/no-img-element
                        ? <img src={item.preview} alt="" width={96} height={80} className="object-contain" />
                        : <Box aria-hidden className="size-8 text-muted" />}
                    </Card>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Group>
      </main>
    </div>
  );
}
