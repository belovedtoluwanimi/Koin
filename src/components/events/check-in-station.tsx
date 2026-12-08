"use client";
import { Camera, CameraOff, Check, CircleAlert, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { checkInTicketAction, registrationStatusAction } from "@/app/w/[org]/(shell)/events/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import type { CheckInResult } from "@/server/services/event-tickets";

type Guest = { id: string; name: string; guests: number; status: string; ticketCode: string | null };

// Not in TypeScript's DOM types yet. Chrome on Android has it; Safari doesn't, so typing the code stays.
type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };
declare global {
  interface Window {
    BarcodeDetector?: new (opts: { formats: string[] }) => Detector;
  }
}

/** The door: scan a ticket's QR code, type its code, or find someone by name. */
export function CheckInStation({ slug, eventId, people }: { slug: string; eventId: string; people: Guest[] }) {
  const [result, setResult] = useState<CheckInResult | null>(null);
  const [code, setCode] = useState("");
  const [query, setQuery] = useState("");
  const [pending, start] = useTransition();
  const [checkedIn, setCheckedIn] = useState<Set<string>>(() => new Set(people.filter((p) => p.status === "attended").map((p) => p.id)));
  const [camera, setCamera] = useState<"off" | "on" | "unsupported" | "denied">("off");
  const video = useRef<HTMLVideoElement>(null);
  const lastScan = useRef<{ code: string; at: number }>({ code: "", at: 0 });

  const submit = (raw: string) =>
    start(async () => {
      const r = await checkInTicketAction(slug, eventId, raw);
      setResult(r);
      if (r.ok && r.registrationId) setCheckedIn((s) => new Set(s).add(r.registrationId!));
      if (r.ok) setCode("");
    });

  useEffect(() => {
    if (camera !== "on") return;
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const detector = new window.BarcodeDetector!({ formats: ["qr_code"] });
    const tick = async () => {
      if (stopped) return;
      const v = video.current;
      if (v && v.readyState >= 2) {
        try {
          const [found] = await detector.detect(v);
          const now = Date.now();
          // The same ticket stays in view for a moment: only check it in once.
          if (found?.rawValue && (found.rawValue !== lastScan.current.code || now - lastScan.current.at > 5000)) {
            lastScan.current = { code: found.rawValue, at: now };
            submit(found.rawValue);
          }
        } catch {
          // A frame that couldn't be read; try the next one.
        }
      }
      timer = setTimeout(tick, 300);
    };
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play();
        }
        tick();
      })
      .catch(() => setCamera("denied"));
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- submit only uses stable values
  }, [camera]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return people.filter((p) => p.name.toLowerCase().includes(q) || p.ticketCode?.toLowerCase() === q).slice(0, 8);
  }, [people, query]);

  const here = people.filter((p) => checkedIn.has(p.id)).reduce((n, p) => n + 1 + p.guests, 0);
  // Only people with a place are expected; the waiting list and unpaid tickets aren't (yet).
  const expected = people.filter((p) => p.status === "registered" || p.status === "attended" || checkedIn.has(p.id)).reduce((n, p) => n + 1 + p.guests, 0);

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-sand-600" data-testid="checkin-count">
        <span className="tabular font-semibold text-ink">{here}</span> of {expected} {expected === 1 ? "place" : "places"} checked in
      </p>

      {result && (
        <div
          role="status"
          data-testid="checkin-result"
          className={cn("flex items-start gap-3 rounded-lg p-4 text-base font-medium", result.ok ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-900")}
        >
          {result.ok ? <Check className="mt-0.5 size-5 shrink-0" /> : <CircleAlert className="mt-0.5 size-5 shrink-0" />}
          {result.message}
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-lg border border-sand-200 bg-white p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">Scan a ticket</h2>
          {camera === "on" ? (
            <Button size="sm" variant="ghost" onClick={() => setCamera("off")}>
              <CameraOff /> Stop camera
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setCamera(typeof window !== "undefined" && window.BarcodeDetector && navigator.mediaDevices ? "on" : "unsupported")}
            >
              <Camera /> Use camera
            </Button>
          )}
        </div>
        {camera === "on" && <video ref={video} muted playsInline className="aspect-video w-full rounded-md bg-black object-cover" />}
        {camera === "unsupported" && <p className="text-xs text-sand-500">This browser can&apos;t scan QR codes. Use Chrome on Android, or type the code from the ticket below.</p>}
        {camera === "denied" && <p className="text-xs text-sand-500">KOIN couldn&apos;t use the camera. Allow camera access in your browser, or type the code below.</p>}
        <form
          className="flex gap-2"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (code.trim()) submit(code);
          }}
        >
          <Input aria-label="Ticket code" value={code} onChange={(ev) => setCode(ev.target.value.toUpperCase())} placeholder="Ticket code, e.g. K7M2QX9P" autoCapitalize="characters" autoComplete="off" className="font-mono" />
          <Button type="submit" loading={pending}>
            Check in
          </Button>
        </form>
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-sand-200 bg-white p-4">
        <h2 className="text-sm font-semibold">No ticket? Find them by name</h2>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sand-400" />
          <Input aria-label="Find by name" value={query} onChange={(ev) => setQuery(ev.target.value)} placeholder="Start typing a name" className="pl-9" />
        </div>
        {query.trim() && matches.length === 0 && <p className="text-sm text-sand-500">No one registered by that name.</p>}
        <ul className="divide-y divide-sand-100">
          {matches.map((p) => {
            const done = checkedIn.has(p.id);
            const ready = p.status === "registered" || p.status === "attended";
            return (
              <li key={p.id} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{p.name}</p>
                  <p className="text-xs text-sand-500">
                    {p.guests ? `+${p.guests} ${p.guests === 1 ? "guest" : "guests"}` : "No guests"}
                    {!ready && ` · ${p.status === "waitlisted" ? "on the waiting list" : "not paid yet"}`}
                  </p>
                </div>
                {done ? (
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700">
                    <Check className="size-4" /> Here
                  </span>
                ) : (
                  <Button
                    size="sm"
                    variant={ready ? "subtle" : "ghost"}
                    disabled={!ready}
                    loading={pending}
                    aria-label={`Check in ${p.name}`}
                    onClick={() =>
                      start(async () => {
                        const r = await registrationStatusAction(slug, eventId, p.id, "attended");
                        if (r?.error) setResult({ ok: false, message: r.error });
                        else {
                          setResult({ ok: true, message: `Welcome, ${p.name}.` });
                          setCheckedIn((s) => new Set(s).add(p.id));
                        }
                      })
                    }
                  >
                    Check in
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
