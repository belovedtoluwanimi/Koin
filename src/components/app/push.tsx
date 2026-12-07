"use client";
import { BellRing, Laptop, Smartphone, Share, SquarePlus, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState, useTransition } from "react";
import { disablePushAction, enablePushAction, removePushDeviceAction, testPushAction } from "@/app/w/[org]/(shell)/push-actions";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn, relative } from "@/lib/utils";

/**
 * Push notifications on this device. Browsers only show the "Allow
 * notifications?" prompt after a tap, and a "Block" can't be asked again, so
 * KOIN explains first and only asks when the person presses "Turn on".
 */

type State = "checking" | "unsupported" | "ios-install" | "denied" | "off" | "on";

function base64ToBytes(b64: string) {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

function isIos() {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}
function isInstalled() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** "Chrome on Windows", "Safari on iPhone"… so people can tell their devices apart. */
export function deviceLabel(ua = navigator.userAgent) {
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /SamsungBrowser/.test(ua)
      ? "Samsung Internet"
      : /OPR\//.test(ua)
        ? "Opera"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : /Chrome\//.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua)
              ? "Safari"
              : "Browser";
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X/.test(ua)
            ? "Mac"
            : /Linux/.test(ua)
              ? "Linux"
              : "this device";
  return `${browser} on ${os}`;
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration("/")) ?? navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
}

export function usePush(slug: string, publicKey: string | null) {
  const [state, setState] = useState<State>("checking");
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const refresh = useCallback(async () => {
    if (!publicKey || !("serviceWorker" in navigator) || !("Notification" in window)) {
      return setState(isIos() && !isInstalled() ? "ios-install" : "unsupported");
    }
    if (!("PushManager" in window)) return setState(isIos() && !isInstalled() ? "ios-install" : "unsupported");
    try {
      const reg = await registration();
      const sub = await reg.pushManager.getSubscription();
      setEndpoint(sub?.endpoint ?? null);
      setState(Notification.permission === "denied" ? "denied" : sub && Notification.permission === "granted" ? "on" : "off");
      // Keep the server in step with this browser (e.g. a different person signed in here) once per visit.
      const key = `koin-push-synced:${slug}`;
      if (sub && Notification.permission === "granted" && !sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, "1");
        void enablePushAction(slug, sub.toJSON(), deviceLabel());
      }
    } catch {
      setState("unsupported");
    }
  }, [publicKey, slug]);

  useEffect(() => {
    // Checking the browser is asynchronous; state is set when it answers.
    void Promise.resolve().then(refresh);
  }, [refresh]);

  const enable = () =>
    start(async () => {
      try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setState(permission === "denied" ? "denied" : "off");
          toast(permission === "denied" ? "Notifications are blocked for KOIN in this browser." : "Notifications weren't turned on.", "error");
          return;
        }
        const reg = await registration();
        await navigator.serviceWorker.ready;
        const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ToBytes(publicKey!) }));
        const r = await enablePushAction(slug, sub.toJSON(), deviceLabel());
        if (r?.error) {
          toast(r.error, "error");
          return;
        }
        setEndpoint(sub.endpoint);
        setState("on");
        toast(r?.message ?? "Notifications are on.", "success");
      } catch {
        toast("This browser couldn't turn notifications on. Try again, or use Chrome, Edge, Firefox or Safari.", "error");
        await refresh();
      }
    });

  const disable = () =>
    start(async () => {
      const reg = await registration();
      const sub = await reg.pushManager.getSubscription();
      const ep = sub?.endpoint ?? endpoint;
      await sub?.unsubscribe().catch(() => {});
      if (ep) await disablePushAction(slug, ep);
      setEndpoint(null);
      setState("off");
      toast("Notifications are off for this device.", "success");
    });

  const test = () =>
    start(async () => {
      const r = await testPushAction(slug, endpoint ?? undefined);
      toast(r?.error ?? r?.message ?? "Sent.", r?.error ? "error" : "success");
    });

  return { state, pending, enable, disable, test };
}

function IosSteps({ className }: { className?: string }) {
  return (
    <ol className={cn("flex flex-col gap-1.5 text-[13px] text-sand-700", className)}>
      <li className="flex items-center gap-2">
        <span className="grid size-5 place-items-center rounded-full bg-emerald-100 text-[11px] font-semibold text-emerald-800">1</span>
        Tap <Share className="inline size-4" aria-label="Share" /> Share in Safari
      </li>
      <li className="flex items-center gap-2">
        <span className="grid size-5 place-items-center rounded-full bg-emerald-100 text-[11px] font-semibold text-emerald-800">2</span>
        Choose <SquarePlus className="inline size-4" aria-hidden /> “Add to Home Screen”
      </li>
      <li className="flex items-center gap-2">
        <span className="grid size-5 place-items-center rounded-full bg-emerald-100 text-[11px] font-semibold text-emerald-800">3</span>
        Open KOIN from the new icon and turn notifications on
      </li>
    </ol>
  );
}

const DISMISS_KEY = "koin-push-card-hidden-until";

/** 1. The Overview card: the main ask, shown only on devices that haven't turned push on. "Not now" hides it for 30 days. */
export function PushCard({ slug, publicKey }: { slug: string; publicKey: string | null }) {
  const p = usePush(slug, publicKey);
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    void Promise.resolve().then(() => setHidden(Number(localStorage.getItem(DISMISS_KEY) ?? 0) > Date.now()));
  }, []);
  if (hidden || (p.state !== "off" && p.state !== "ios-install")) return null;
  const notNow = () => {
    localStorage.setItem(DISMISS_KEY, String(Date.now() + 30 * 24 * 3600 * 1000));
    setHidden(true);
  };
  return (
    <section aria-label="Turn on notifications" className="relative mb-6 flex animate-rise flex-col gap-4 overflow-hidden rounded-lg border border-emerald-200 bg-emerald-50 p-5 sm:flex-row sm:items-center">
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-emerald-600 text-white shadow-[0_6px_20px_-6px_rgb(28_111_81/0.6)]">
        <BellRing className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-[15px] font-semibold text-ink">Never miss someone who needs you</h2>
        {p.state === "ios-install" ? (
          <>
            <p className="mt-1 text-[13px] text-sand-700">To get alerts on this iPhone, add KOIN to your Home Screen first:</p>
            <IosSteps className="mt-2" />
          </>
        ) : (
          <p className="mt-1 text-[13px] text-sand-700">Get an alert on this device when a visitor, follow-up or care case is given to you, even when KOIN is closed.</p>
        )}
      </div>
      <div className="flex shrink-0 gap-2">
        {p.state === "off" && (
          <Button onClick={p.enable} loading={p.pending}>
            Turn on
          </Button>
        )}
        <Button variant="ghost" onClick={notNow}>
          Not now
        </Button>
      </div>
      <button type="button" onClick={notNow} aria-label="Hide" className="absolute top-2 right-2 rounded p-1 text-sand-500 hover:text-ink sm:hidden">
        <X className="size-4" />
      </button>
    </section>
  );
}

/** 2. The Notifications page: a quiet line for the people most likely to want it. */
export function PushStrip({ slug, publicKey }: { slug: string; publicKey: string | null }) {
  const p = usePush(slug, publicKey);
  if (p.state !== "off" && p.state !== "ios-install") return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-sand-200 bg-surface px-4 py-3 shadow-card">
      <BellRing className="size-4 text-emerald-700" />
      <p className="flex-1 text-[13px] text-sand-700">
        {p.state === "ios-install" ? "Get these on your iPhone: add KOIN to your Home Screen (Share → Add to Home Screen), then turn them on." : "Get these on your phone or computer, even when KOIN is closed."}
      </p>
      {p.state === "off" && (
        <Button size="sm" variant="subtle" onClick={p.enable} loading={p.pending}>
          Turn on
        </Button>
      )}
    </div>
  );
}

type Device = { id: string; label: string; endpoint: string; createdAt: string; lastSentAt: string | null };

/** 3. Account → Notifications: this device, a test, and every device that gets alerts. */
export function PushSettings({ slug, publicKey, devices }: { slug: string; publicKey: string | null; devices: Device[] }) {
  const p = usePush(slug, publicKey);
  const [removing, startRemove] = useTransition();
  const status: Record<State, string> = {
    checking: "Checking this browser…",
    unsupported: "This browser can't show KOIN notifications. Chrome, Edge, Firefox and Safari can.",
    "ios-install": "On iPhone and iPad, KOIN needs to be on your Home Screen first.",
    denied: "Notifications are blocked for KOIN in this browser. Allow them in the browser's site settings (the icon left of the address), then come back.",
    off: "Off on this device.",
    on: "On for this device.",
  };
  return (
    <div className="flex flex-col gap-4" data-testid="push-settings">
      <div className="flex flex-col gap-3 rounded-md border border-sand-200 p-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">Phone and computer notifications</p>
          <p className="mt-0.5 text-[13px] text-sand-600" aria-live="polite">
            {status[p.state]}
          </p>
          {p.state === "ios-install" && <IosSteps className="mt-2" />}
        </div>
        <div className="flex shrink-0 gap-2">
          {p.state === "off" && (
            <Button onClick={p.enable} loading={p.pending}>
              Turn on for this device
            </Button>
          )}
          {p.state === "on" && (
            <>
              <Button variant="secondary" onClick={p.test} loading={p.pending}>
                Send me a test
              </Button>
              <Button variant="ghost" onClick={p.disable} disabled={p.pending}>
                Turn off
              </Button>
            </>
          )}
        </div>
      </div>
      {devices.length > 0 && (
        <div>
          <p className="mb-2 text-[13px] font-medium text-sand-600">Devices that get notifications</p>
          <ul className="divide-y divide-sand-100 rounded-md border border-sand-200">
            {devices.map((d) => {
              const phone = /iPhone|iPad|Android/.test(d.label);
              return (
                <li key={d.id} className="flex items-center gap-3 px-4 py-2.5">
                  {phone ? <Smartphone className="size-4 text-sand-500" /> : <Laptop className="size-4 text-sand-500" />}
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-ink">{d.label}</span>
                    <span className="block text-[12px] text-sand-500">
                      Added {relative(d.createdAt)}
                      {d.lastSentAt ? ` · last alert ${relative(d.lastSentAt)}` : ""}
                    </span>
                  </span>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Remove ${d.label}`}
                    loading={removing}
                    onClick={() =>
                      startRemove(async () => {
                        const r = await removePushDeviceAction(slug, d.id);
                        toast(r?.error ?? r?.message ?? "Removed.", r?.error ? "error" : "success");
                      })
                    }
                  >
                    <Trash2 />
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
