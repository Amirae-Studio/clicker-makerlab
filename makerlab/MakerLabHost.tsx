import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AccessContext, HostContext, type Access, type Host, type Offer, type Plan } from "@/lib/host";
import { BridgeError, ERROR_CODE, createMakerLabSDK, type DisplayPrice, type GeneratorPaymentInfo, type MakerLabSDK } from "./sdk/index";

const appId = new URLSearchParams(window.location.search).get("appId") ?? "";
/** MakerLab embeds the page with ?appId=. Opened directly, the studio works alone and downloads files itself. */
const EMBEDDED = window.parent !== window && appId !== "";

/** Purchases are stored against these keys, so a published one never changes. See paid-features.md. */
const KEYS: Record<Plan, string> = { pro: "pro_pack", commercial: "commercial_eeee" };

type Status = "connecting" | "ready" | "lost" | "failed";

// One connection per page, outside React: StrictMode and remounts would
// otherwise create a second SDK instance.
let connection: Promise<MakerLabSDK> | null = null;
const onLost = new Set<() => void>();
const onPayment = new Set<(payment: GeneratorPaymentInfo) => void>();

function connect() {
  connection ??= (async () => {
    const sdk = createMakerLabSDK({ appId });
    await sdk.init({
      timeout: 20000, // the default 10 s is tight on slow connections
      onPaymentChange: ({ payment }) => onPayment.forEach((f) => f(payment)),
      onDisconnect: () => onLost.forEach((f) => f()),
      onError: (error) => console.error("[MakerLab]", error),
    });
    window.addEventListener("pagehide", () => sdk.destroy(), { once: true });
    return sdk;
  })();
  return connection;
}

const failure = (code: string, message?: string) =>
  code === ERROR_CODE.CAPABILITY_NOT_GRANTED ? "Exporting isn’t enabled for this app."
    : `MakerLab couldn’t export this clicker. ${message || code}`;

const accessFailure = (code: string) =>
  code === ERROR_CODE.ACCESS_DENIED ? "Purchase is required to use this feature."
    : code === ERROR_CODE.PAYMENT_FAILED ? "Payment was not completed. Please try again."
    : code === ERROR_CODE.ACCESS_TOKEN_INVALID ? "MakerLab couldn’t verify your purchase. Please try again."
    : code === ERROR_CODE.ACCESS_CHECK_FAILED ? "Network error. Please try again later."
    : code === ERROR_CODE.CAPABILITY_NOT_GRANTED ? "This feature is currently unavailable."
    : "Something went wrong. Please try again.";

/** Amounts are the price times 1000, in the visitor's own currency when MakerLab knows it. */
function money(price: DisplayPrice) {
  const { amount, currencySign } = price.preference ?? price.origin;
  return currencySign + (amount / 1000).toFixed(2).replace(/\.00$/, "");
}

function offerFor(payment: GeneratorPaymentInfo | null, plan: Plan): Offer | undefined {
  const f = payment?.functions.find((item) => item.functionKey === KEYS[plan]);
  if (!f) return undefined;
  if (!f.useDiscount) return { price: money(f.originPriceDisplay) };
  const end = f.discountConfig?.endTime;
  return { price: money(f.discountPriceDisplay), was: money(f.originPriceDisplay), until: end ? new Date(end * 1000).toLocaleDateString() : undefined };
}

export function MakerLabHost({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("connecting");
  const [sdk, setSdk] = useState<MakerLabSDK | null>(null);
  const [payment, setPayment] = useState<GeneratorPaymentInfo | null>(null);

  useEffect(() => {
    if (!EMBEDDED) return;
    let alive = true;
    const lost = () => setStatus("lost");
    const paid = (next: GeneratorPaymentInfo) => setPayment({ ...next });
    onLost.add(lost);
    onPayment.add(paid);
    connect().then((s) => {
      if (!alive) return;
      setSdk(s);
      if (s.context) paid(s.context.payment);
      setStatus(s.state === "ready" ? "ready" : "lost");
    }, (error: unknown) => {
      if (!alive) return;
      console.error("[MakerLab] couldn’t connect", error);
      setStatus("failed");
    });
    return () => { alive = false; onLost.delete(lost); onPayment.delete(paid); };
  }, []);

  const host = useMemo<Host | null>(() => !EMBEDDED ? null : {
    ready: status === "ready",
    async exportFile(file, { print = true } = {}) {
      if (!sdk || sdk.state !== "ready") throw new Error("Clicker Labs isn’t connected to MakerLab. Reload the page and try again.");
      try {
        const result = await sdk.export({ artifacts: [file], ...(!print && { printerType: "2D" }) });
        if (result.success) return true;
        // Cancelling can arrive as a failed result as well as a rejection.
        if (result.errorCode === ERROR_CODE.EXPORT_USER_CANCELLED) return false;
        throw new Error(failure(result.errorCode, result.errorMessage));
      } catch (error) {
        if (!(error instanceof BridgeError)) throw error;
        if (error.code === ERROR_CODE.EXPORT_USER_CANCELLED) return false;
        console.error("[MakerLab] export failed", error);
        throw new Error(failure(error.code, error.message));
      }
    },
  }, [sdk, status]);

  const access = useMemo<Access | null>(() => {
    // Opened directly there is nobody to buy from. Leave it unlocked while developing, locked once released.
    if (!EMBEDDED && process.env.NODE_ENV === "development") return null;
    // Commercial includes Pro. MakerLab doesn't know that, so check the license for people who only have that.
    const owns = (plan: Plan) => !!payment && !!sdk?.isUnlocked(KEYS[plan]);
    const commercial = owns("commercial"), pro = owns("pro");
    return {
      pro: pro || commercial,
      offers: { pro: offerFor(payment, "pro"), commercial: offerFor(payment, "commercial") },
      async request(plan) {
        if (!sdk || sdk.state !== "ready") throw new Error("Clicker Labs isn’t connected to MakerLab. Reload the page and try again.");
        try {
          await sdk.requestAccess(KEYS[plan === "pro" && commercial && !pro ? "commercial" : plan]);
          return true;
        } catch (error) {
          const code = error instanceof BridgeError ? error.code : "";
          if (code === ERROR_CODE.PAYMENT_CANCELLED) return false;
          console.error("[MakerLab] access check failed", error);
          throw new Error(accessFailure(code));
        }
      },
    };
  }, [sdk, payment]);

  return (
    <HostContext value={host}>
      <AccessContext value={access}>
      {children}
      </AccessContext>
      {EMBEDDED && (status === "lost" || status === "failed") && (
        <div role="alert" className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-line bg-panel px-4 py-2.5 text-xs font-semibold text-ink shadow-soft">
          {status === "lost" ? "The connection to MakerLab was lost, so exporting is off." : "Couldn’t connect to MakerLab, so exporting is off."}
          <button type="button" onClick={() => window.location.reload()} className="rounded-lg bg-accent px-2.5 py-1 text-white">Reload</button>
        </div>
      )}
    </HostContext>
  );
}
