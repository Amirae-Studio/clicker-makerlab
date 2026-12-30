"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { FolderOpen, Loader2, Shapes, Trash2, X } from "lucide-react";
import { deleteSaved, listSaved, type SavedClicker } from "@/lib/savedClickers";
import { Btn } from "./ui";

const when = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

/** The clickers saved in this browser. */
export function SavedDialog({ close, onOpen, onFile }: {
  close: () => void; onOpen: (item: SavedClicker) => Promise<void>; onFile: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<SavedClicker[] | null>(null);
  const [error, setError] = useState("");
  // Asked inside the dialog, because MakerLab's iframe can block window.confirm.
  const [deleting, setDeleting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = ref.current!;
    let alive = true;
    dialog.showModal();
    listSaved().then(list => { if (alive) setItems(list); }, () => {
      if (alive) setError("This browser is blocking storage, so saved clickers can’t be shown. You can still open a project file.");
    });
    return () => { alive = false; dialog.close(); };
  }, []);

  const open = async (item: SavedClicker) => {
    setBusy(true);
    setError("");
    try { await onOpen(item); } catch { setError(`Couldn’t open “${item.name}”.`); setBusy(false); }
  };
  const remove = async (id: string) => {
    setBusy(true);
    setError("");
    try {
      await deleteSaved(id);
      setItems(list => list && list.filter(item => item.id !== id));
      setDeleting(null);
    } catch { setError("Couldn’t delete that clicker. Try again."); }
    setBusy(false);
  };

  return (
    <dialog ref={ref} aria-labelledby="saved-title" onCancel={e => { e.preventDefault(); close(); }}
      onClick={e => { if (e.target === e.currentTarget) close(); }}
      className="m-auto w-[min(680px,94vw)] overflow-hidden rounded-2xl border border-line bg-panel text-ink shadow-soft backdrop:bg-black/40">
      <div className="flex max-h-[min(640px,86vh)] flex-col">
        <header className="flex items-center gap-3 border-b border-line py-3 pl-5 pr-3">
          <h2 id="saved-title" className="flex-1 font-display text-xl font-semibold">Your saved clickers</h2>
          <button type="button" onClick={close} aria-label="Close" title="Close" className="grid size-8 place-items-center rounded-lg text-muted transition hover:bg-sunk hover:text-ink"><X className="size-4" /></button>
        </header>
        <div className="scroll-thin min-h-40 flex-1 overflow-y-auto p-5">
          {error && <p role="alert" className="mb-4 rounded-xl bg-sunk px-3 py-2.5 text-[13px] text-ink-2">{error}</p>}
          {!items && !error && <Loader2 aria-label="Loading" className="mx-auto mt-10 size-6 animate-spin text-accent" />}
          {items?.length === 0 && (
            <div className="grid place-items-center gap-2 py-8 text-center">
              <Shapes className="size-8 text-muted" />
              <p className="text-sm font-semibold">No saved clickers yet</p>
              <p className="text-[13px] text-ink-2">Press Save and your clicker will show up here.</p>
            </div>
          )}
          {!!items?.length && (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {items.map(item => (
                <li key={item.id} className="relative overflow-hidden rounded-2xl border-2 border-line transition focus-within:border-accent hover:border-accent">
                  <button type="button" disabled={busy} onClick={() => void open(item)} className="block w-full text-left outline-none">
                    <span className="grid aspect-[6/5] w-full place-items-center bg-sunk/60">
                      {item.preview ? <Image src={item.preview} alt="" width={384} height={320} unoptimized className="size-full object-contain p-2" />
                        : <Shapes className="size-8 text-muted" />}
                    </span>
                    <span className="block py-2.5 pl-3 pr-11">
                      <span className="block truncate text-[13px] font-bold">{item.name}</span>
                      <span className="block truncate text-[11px] text-ink-2">{when.format(item.savedAt)}</span>
                    </span>
                  </button>
                  <button type="button" disabled={busy} onClick={() => setDeleting(item.id)} aria-label={`Delete ${item.name}`} title="Delete"
                    className="absolute bottom-3 right-2 grid size-8 place-items-center rounded-lg text-muted transition hover:bg-sunk hover:text-ink"><Trash2 className="size-4" /></button>
                  {deleting === item.id && (
                    <div role="group" aria-label={`Delete ${item.name}?`} className="absolute inset-0 grid place-content-center gap-3 bg-panel/95 p-3 text-center">
                      <p className="text-[13px] font-semibold">Delete this clicker for good?</p>
                      <div className="flex justify-center gap-2">
                        <Btn disabled={busy} onClick={() => setDeleting(null)}>Keep</Btn>
                        <Btn variant="primary" disabled={busy} onClick={() => void remove(item.id)}>Delete</Btn>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3">
          <p className="min-w-0 flex-1 text-xs text-ink-2">Saved in this browser only. Clearing its data removes them.</p>
          <Btn variant="outline" onClick={onFile}><FolderOpen className="size-4" />Open a file</Btn>
        </footer>
      </div>
    </dialog>
  );
}
