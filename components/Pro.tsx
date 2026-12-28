"use client";
import { useContext, useEffect, useRef, useState } from "react";
import { Check, Crown, Loader2, Store } from "lucide-react";
import { AccessContext, type Access, type Offer, type Plan } from "@/lib/host";
import { describeUse, isProFeature, isProStarter, isProTexture, type ProUse } from "@/lib/pro";
import { TEXTURES } from "@/lib/shell";
import { STARTER_GROUPS } from "@/lib/starters";
import { Btn, cx } from "./ui";

/** Marks a Pro feature. Shown only to people who don't have Pro. */
export function ProBadge({ className }: { className?: string }) {
  const access = useContext(AccessContext);
  return access && !access.pro ? <ProTag className={className} /> : null;
}

export function ProTag({ className }: { className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1 rounded-full bg-ink px-1.5 py-0.5 text-[10px] font-bold leading-none text-panel", className)}>
      <Crown aria-hidden className="size-2.5" />Pro
    </span>
  );
}

type Ask = { use: ProUse | null; done: (ok: boolean) => void };

/**
 * Pro checks for the studio. `ask` resolves true when a Pro feature may run. People
 * without Pro see the upgrade screen first; owners are checked with MakerLab quietly.
 */
export function useProGate(onError: (message: string) => void) {
  const access = useContext(AccessContext);
  const [asking, setAsking] = useState<Ask | null>(null);
  const checking = useRef<Promise<boolean> | null>(null);

  const ask = async (use: ProUse | null): Promise<boolean> => {
    if (!access) return true;
    if (!access.pro) return new Promise(done => setAsking({ use, done }));
    try {
      // Fast edits share one check, so they are applied in the order they were made.
      checking.current ??= access.request("pro").finally(() => { checking.current = null; });
      return await checking.current;
    } catch (error) {
      onError(error instanceof Error ? error.message : "Couldn’t check your Pro purchase. Please try again.");
      return false;
    }
  };

  const dialog = access && asking && (
    <ProDialog access={access} use={asking.use} done={ok => { setAsking(null); asking.done(ok); }} />
  );
  return { access, ask, dialog };
}

const FEATURES = [
  "Every ready-made clicker in the starter kit",
  STARTER_GROUPS.some(g => g.ids.some(isProStarter)) && "Every 3D clicker, ready to customise",
  TEXTURES.some(t => isProTexture(t.id)) && (isProTexture("custom") ? "All wall patterns, or make your own" : "All wall patterns"),
  isProFeature("message") && "Your own text on the base, in any colour",
  isProFeature("feet") && "Dimples for rubber feet",
].filter(f => f !== false);

const Price = ({ offer }: { offer: Offer }) => <>{offer.was && <s className="font-medium opacity-60">{offer.was}</s>}<span>{offer.price}</span></>;

function ProDialog({ access, use, done }: { access: Access; use: ProUse | null; done: (ok: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState<Plan | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  const buy = async (plan: Plan) => {
    setBusy(plan);
    setError("");
    try {
      if (await access.request(plan)) return done(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    }
    setBusy(null);
  };

  const { pro, commercial } = access.offers;
  return (
    <dialog ref={ref} aria-labelledby="pro-title" onCancel={e => { e.preventDefault(); if (!busy) done(false); }}
      className="scroll-thin m-auto w-[min(420px,92vw)] rounded-2xl border border-line bg-panel p-5 text-ink shadow-soft backdrop:bg-black/40">
      <h2 id="pro-title" className="flex items-center gap-2.5 font-display text-xl font-semibold">
        <Crown aria-hidden className="size-6 text-accent" />Clicker Labs Pro
      </h2>
      {use && <p className="mt-2 text-[13px] leading-relaxed text-ink-2">{describeUse(use)}</p>}
      <ul className="mt-4 space-y-2 text-[13px] font-medium text-ink">
        {FEATURES.map(f => <li key={f} className="flex items-start gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-accent" />{f}</li>)}
      </ul>
      {/* Buying from MakerLab's own top bar unlocks Pro while this is open. */}
      <Btn variant="primary" className="mt-5 h-11 w-full !text-[14px]" disabled={!!busy || (!pro && !access.pro)} onClick={() => buy("pro")}>
        {busy === "pro" && <Loader2 className="size-4 animate-spin" />}
        {access.pro ? "Continue with Pro" : pro ? <>Unlock Pro <Price offer={pro} /></> : "Pro isn’t available to buy right now"}
      </Btn>
      {pro && !access.pro && (
        <p className="mt-2 text-center text-xs text-ink-2">Pay once and keep it. For personal use.{pro.was && pro.until && ` Offer ends ${pro.until}.`}</p>
      )}
      {commercial && !access.pro && (
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-sunk p-3">
          <Store aria-hidden className="size-5 shrink-0 text-ink-2" />
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-ink-2"><b className="block text-[13px] text-ink">Selling your clickers?</b>The commercial license lets you sell prints. Pro is included.</p>
          <Btn variant="outline" className="shrink-0" disabled={!!busy} onClick={() => buy("commercial")}>
            {busy === "commercial" && <Loader2 className="size-4 animate-spin" />}<Price offer={commercial} />
          </Btn>
        </div>
      )}
      {error && <p role="alert" className="mt-3 rounded-xl bg-amber-100 px-3 py-2.5 text-xs font-medium text-amber-900">{error}</p>}
      <div className="mt-4 flex justify-end"><Btn onClick={() => done(false)} disabled={!!busy}>Not now</Btn></div>
    </dialog>
  );
}
