"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import { Car, ChevronLeft, ChevronRight, Flag, Hand, Heart, Lightbulb, PawPrint, Search, Smile, Sparkles, Trophy, Utensils, X } from "lucide-react";
import data from "emojibase-data/en/compact.json";
import { MAKERLAB_BUILD } from "@/lib/assets";
import { loadTwemojiPack, twemojiFromPack, twemojiUrl } from "@/lib/vectorize";
import { cx } from "./ui";

type Emoji = (typeof data)[number];
const categories = [
  { label: "Featured", icon: Sparkles, group: -1 },
  { label: "Smileys & emotion", icon: Smile, group: 0 },
  { label: "People & body", icon: Hand, group: 1 },
  { label: "Animals & nature", icon: PawPrint, group: 3 },
  { label: "Food & drink", icon: Utensils, group: 4 },
  { label: "Travel & places", icon: Car, group: 5 },
  { label: "Activities", icon: Trophy, group: 6 },
  { label: "Objects", icon: Lightbulb, group: 7 },
  { label: "Symbols", icon: Heart, group: 8 },
  { label: "Flags", icon: Flag, group: 9 },
];
const pageSize = 24;
const catalog = data.filter(e => e.group !== undefined);
const byCharacter = new Map(catalog.flatMap(e => [e, ...(e.skins ?? [])])
  .map(e => [e.unicode.replaceAll("\uFE0F", ""), e]));
const featured = Array.from("☕🧋🍵🐱🐶🐻🐰🦊🐸🐼🌸🌈⭐🍓🍩🍕🎮💖🔥🍀🦄👾🎄🎃", char => byCharacter.get(char)!);

function search(query: string) {
  const exact = byCharacter.get(query.replaceAll("\uFE0F", ""));
  if (exact) return [exact];
  const terms = query.split(/\s+/);
  return catalog.filter(e => {
    const keywords = [e.label, ...(e.tags ?? [])].join(" ").toLowerCase().split(/[\s-]+/);
    return terms.every(term => keywords.some(word => word.startsWith(term))) || e.label.toLowerCase().includes(query);
  }).sort((a, b) => Number(b.label.toLowerCase().startsWith(query)) - Number(a.label.toLowerCase().startsWith(query)));
}

interface Props {
  selected?: string;
  busy: boolean;
  onPick: (hexcode: string, label: string) => void;
}

export default function EmojiPicker({ selected, busy, onPick }: Props) {
  const [category, setCategory] = useState(categories[0]);
  const [input, setInput] = useState("");
  const [page, setPage] = useState(0);
  const [pack, setPack] = useState<Record<string, string> | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!MAKERLAB_BUILD) return;
    let alive = true;
    loadTwemojiPack().then(p => { if (alive) setPack(p); }, () => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);
  const picture = (hexcode: string) => !MAKERLAB_BUILD ? twemojiUrl(hexcode) : pack && twemojiFromPack(pack, hexcode);
  const query = input.trim().toLowerCase();
  const results = query ? search(query) : category.group === -1 ? featured
    : catalog.filter(e => e.group === category.group || (category.group === 1 && e.group === 2));
  const pages = Math.ceil(results.length / pageSize);
  const visible = results.slice(page * pageSize, (page + 1) * pageSize);
  const family = visible.find(e => e.skins && [e, ...e.skins].some(v => v.hexcode === selected));
  const updateQuery = (value: string) => { setInput(value); setPage(0); };

  const tile = (emoji: Emoji) => {
    const active = selected === emoji.hexcode;
    const src = picture(emoji.hexcode);
    return (
      <button key={emoji.hexcode} type="button" disabled={busy} title={emoji.label} aria-pressed={active}
        onClick={() => onPick(emoji.hexcode, emoji.label)}
        className={cx("grid aspect-square place-items-center rounded-xl transition focus-visible:outline-accent disabled:cursor-wait",
          active ? "bg-accent-soft ring-2 ring-accent" : "bg-sunk hover:scale-105 hover:bg-line")}>
        {src && <Image unoptimized src={src} alt={emoji.label} width={29} height={29} />}
      </button>
    );
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 rounded-xl border border-line bg-panel px-3 focus-within:border-accent">
        <Search className="size-4 text-muted" />
        <input aria-label="Search all emoji" placeholder="Search all emoji" value={input} onChange={e => updateQuery(e.target.value)}
          className="h-9 min-w-0 flex-1 text-xs outline-none placeholder:text-muted" />
        {input && <button type="button" aria-label="Clear search" onClick={() => updateQuery("")}><X className="size-4 text-muted" /></button>}
      </div>
      <div className="grid grid-cols-10 gap-0.5">
        {categories.map(c => {
          const active = !query && c === category;
          return (
            <button key={c.group} title={c.label} aria-label={c.label} aria-pressed={active} type="button"
              onClick={() => { setCategory(c); updateQuery(""); }}
              className={cx("grid h-8 place-items-center rounded-lg", active ? "bg-accent-soft text-accent" : "text-ink-2 hover:bg-sunk")}>
              <c.icon className="size-4" />
            </button>
          );
        })}
      </div>
      <div className="flex h-7 items-center justify-between text-[11px] font-semibold text-ink-2">
        <span aria-live="polite">{query ? `${results.length} matching emoji` : category.label}</span>
        {pages > 1 && (
          <div className="flex items-center gap-1 tabular-nums">
            <button type="button" aria-label="Previous emoji page" disabled={!page} onClick={() => setPage(page - 1)}
              className="rounded-lg p-1.5 hover:bg-sunk disabled:opacity-30"><ChevronLeft className="size-4" /></button>
            {page + 1} / {pages}
            <button type="button" aria-label="Next emoji page" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}
              className="rounded-lg p-1.5 hover:bg-sunk disabled:opacity-30"><ChevronRight className="size-4" /></button>
          </div>
        )}
      </div>
      {failed && <p role="alert" className="text-center text-xs text-muted">Couldn’t load the emoji pictures. Reopen this tab to try again.</p>}
      {results.length ? <div className="grid grid-cols-6 gap-1.5">{visible.map(tile)}</div> :
        <p className="py-4 text-center text-xs text-muted">Try another name or paste an emoji.</p>}
      {family?.skins && (
        <div className="space-y-2">
          <div className="text-[11px] font-semibold text-ink-2">Skin tone</div>
          <div className="grid grid-cols-6 gap-1.5">{[family, ...family.skins].map(tile)}</div>
        </div>
      )}
      <p className="pt-1 text-center text-[10px] text-muted">
        <a className="underline" href="https://github.com/jdecked/twemoji" target="_blank" rel="noreferrer">Twemoji</a> by Twitter &amp; contributors · {" "}
        <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
      </p>
    </div>
  );
}
