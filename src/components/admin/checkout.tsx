"use client";
import { Loader2, LockKeyhole } from "lucide-react";
import { useRouter } from "next/navigation";
import Script from "next/script";
import { useEffect, useState } from "react";
import { startPaymentAction } from "@/app/w/[org]/(shell)/admin/billing/actions";
import { Button } from "@/components/ui/button";

/** Paystack's pop-up (InlineJS v2). Card details are typed into Paystack's own secure window, never into KOIN. */
const PAYSTACK_JS = "https://js.paystack.co/v2/inline.js";

type Callbacks = {
  onSuccess?: (t: { reference?: string }) => void;
  onCancel?: () => void;
  onError?: (e: unknown) => void;
  onBankTransferConfirmationPending?: () => void;
};
type PaystackPopup = { resumeTransaction(accessCode: string, callbacks?: Callbacks): void };

declare global {
  interface Window {
    PaystackPop?: new () => PaystackPopup;
  }
}

/** Waits briefly for Paystack's script if it's still loading. */
async function paystackPop(): Promise<(new () => PaystackPopup) | null> {
  for (let i = 0; i < 50 && !window.PaystackPop; i++) await new Promise((r) => setTimeout(r, 100));
  return window.PaystackPop ?? null;
}

type Started = { url: string; accessCode: string | null; reference: string };

export function PayButton({ slug, plan, interval, amountLabel, disabled }: { slug: string; plan: string; interval: string; amountLabel: string; disabled?: boolean }) {
  const [state, setState] = useState<"idle" | "starting" | "open" | "cancelled" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const paidPage = (reference: string) => `/w/${slug}/admin/billing/paid?reference=${encodeURIComponent(reference)}`;

  async function pay() {
    setError(null);
    setState("starting");
    const fd = new FormData();
    fd.set("slug", slug);
    fd.set("plan", plan);
    fd.set("interval", interval);
    const res = await startPaymentAction(undefined, fd);
    if (!res?.ok) {
      setError(res?.error ?? "We couldn't start the payment. Please try again.");
      setState("idle");
      return;
    }
    const { url, accessCode, reference } = res.data as Started;
    const Pop = accessCode ? await paystackPop() : null;
    // The pop-up couldn't load (blocked or offline): use Paystack's full-page checkout instead.
    if (!Pop || !accessCode) return window.location.assign(url);
    setState("open");
    try {
      new Pop().resumeTransaction(accessCode, {
        onSuccess: () => {
          setState("done");
          window.location.assign(paidPage(reference));
        },
        // A bank transfer that the bank is still confirming.
        onBankTransferConfirmationPending: () => {
          setState("done");
          window.location.assign(paidPage(reference));
        },
        onCancel: () => setState("cancelled"),
        onError: () => window.location.assign(url),
      });
    } catch {
      window.location.assign(url);
    }
  }

  const busy = state === "starting" || state === "open" || state === "done";
  return (
    <div>
      <Script src={PAYSTACK_JS} strategy="afterInteractive" />
      <Button size="lg" className="w-full" onClick={pay} disabled={disabled || busy} data-testid="pay-button">
        {busy ? <Loader2 className="animate-spin" /> : <LockKeyhole />}
        {state === "starting" ? "Opening secure payment…" : state === "open" ? "Complete payment in the Paystack window" : state === "done" ? "Confirming your payment…" : `Pay ${amountLabel}`}
      </Button>
      {state === "cancelled" && !error && (
        <p role="status" className="mt-3 rounded-md bg-sand-100 px-3 py-2 text-[13px] text-sand-700">
          You closed the payment window, so nothing was charged. Press Pay to try again.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-md bg-danger-soft px-3 py-2 text-[13px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Re-checks a payment that's still being confirmed (bank transfers can take a few minutes). */
export function RefreshWhilePending({ every = 6000, times = 20 }: { every?: number; times?: number }) {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    const id = setInterval(() => {
      if (++n > times) return clearInterval(id);
      router.refresh();
    }, every);
    return () => clearInterval(id);
  }, [router, every, times]);
  return null;
}
