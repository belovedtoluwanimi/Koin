"use client";
/**
 * The landing hero's living layer: a fellowship of people turning slowly
 * around the headline (one drifts away and is brought back), live church
 * activity floating beside the words, and a gentle mouse parallax.
 */
import { Cake, HandHeart, HeartHandshake, PhoneCall, UserPlus, Users, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import h from "./hero.module.css";

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Wraps the hero: draws the background layers and feeds the pointer position to them as CSS variables. */
export function HeroStage({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced() || !window.matchMedia("(pointer: fine)").matches) return;
    let frame = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
        el.style.setProperty("--my", (((e.clientY - r.top) / Math.min(r.height, 900)) * 2 - 1).toFixed(3));
      });
    };
    el.addEventListener("pointermove", move);
    return () => {
      el.removeEventListener("pointermove", move);
      cancelAnimationFrame(frame);
    };
  }, []);
  return (
    <section ref={ref} className={cn(h.stage, "relative overflow-hidden", className)}>
      <div className={h.aurora} aria-hidden>
        <span className={cn(h.blob, "top-[8%] left-[18%] size-[520px] bg-emerald-200/70")} />
        <span className={cn(h.blob, "top-[2%] right-[14%] size-[460px] bg-amber-100 dark:bg-emerald-800")} />
        <span className={cn(h.blob, "top-[30%] left-[40%] size-[420px] bg-emerald-100")} />
      </div>
      <div className={h.grid} aria-hidden />
      <FellowshipRings />
      {children}
    </section>
  );
}

// Deterministic pseudo-random so the server and browser draw the same picture.
function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

const C = 550;
const RINGS = (() => {
  const rand = rng(11);
  return [
    { radius: 300, count: 16, size: 5, speed: 150, reverse: false },
    { radius: 385, count: 22, size: 4.2, speed: 200, reverse: true },
    { radius: 470, count: 28, size: 3.4, speed: 260, reverse: false },
  ].map((ring) => ({
    ...ring,
    people: Array.from({ length: ring.count }, (_, i) => {
      const a = ((i + rand() * 0.5) / ring.count) * Math.PI * 2;
      const j = (rand() - 0.5) * 22;
      return { x: C + Math.cos(a) * (ring.radius + j), y: C + Math.sin(a) * (ring.radius + j), r: ring.size * (0.7 + rand() * 0.6), tone: rand(), d: rand() * 5 };
    }),
  }));
})();
const TONES = ["fill-emerald-600", "fill-emerald-400", "fill-amber-400", "fill-sand-400"];
const tone = (t: number) => TONES[t < 0.45 ? 0 : t < 0.75 ? 1 : t < 0.88 ? 2 : 3];

// The one who drifts: sits on the middle ring, lower right.
const WANDER = { x: C + Math.cos(0.35) * 385, y: C + Math.sin(0.35) * 385 };

function FellowshipRings() {
  return (
    <svg viewBox="0 0 1100 1100" className={h.rings} aria-hidden>
      {RINGS.map((ring) => (
        <g key={ring.radius} className={cn(h.orbit, ring.reverse && h.orbitReverse)} style={{ "--speed": `${ring.speed}s` } as CSSProperties}>
          <circle cx={C} cy={C} r={ring.radius} className="fill-none stroke-emerald-700/10 dark:stroke-emerald-300/10" strokeDasharray="2 7" />
          {ring.people.map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={p.r} className={cn(h.person, tone(p.tone))} style={{ "--d": `${-p.d}s` } as CSSProperties} />
          ))}
        </g>
      ))}
      <line x1={WANDER.x} y1={WANDER.y} x2={WANDER.x + 150} y2={WANDER.y + 70} pathLength={1} className={cn(h.tether, "stroke-emerald-600")} strokeWidth={1.5} strokeLinecap="round" />
      <g className={h.wanderer}>
        <circle cx={WANDER.x} cy={WANDER.y} r={14} className={cn(h.wandererGlow, "fill-emerald-500/40")} />
        <circle cx={WANDER.x} cy={WANDER.y} r={6.5} className="fill-amber-500" />
      </g>
    </svg>
  );
}

const WORDS = ["welcomed", "followed up", "discipled", "cared for", "celebrated"];

/** "every person is <welcomed|followed up|…>" — the width is fixed to the longest word so the line never jumps. */
export function RotatingWord({ className }: { className?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (reduced()) return;
    const id = setInterval(() => setI((n) => (n + 1) % WORDS.length), 2800);
    return () => clearInterval(id);
  }, []);
  return (
    <span className={cn(h.rotator, className)}>
      {WORDS.map((w) => (
        <span key={w} className="invisible col-start-1 row-start-1 whitespace-nowrap" aria-hidden>
          {w}
        </span>
      ))}
      <span key={i} className={cn(h.rotatorWord, "col-start-1 row-start-1 text-center")} aria-hidden>
        {WORDS[i]}
      </span>
      <span className="sr-only">welcomed, followed up, discipled, cared for and celebrated</span>
      <span key={`u${i}`} className={h.underline} aria-hidden />
    </span>
  );
}

type Activity = { icon: LucideIcon; tag: string; title: string; meta: string; tint: string };

const ACTIVITY: Activity[] = [
  { icon: UserPlus, tag: "New visitor", title: "Ada filled in a connect card", meta: "Follow-up leader told · just now", tint: "bg-emerald-50 text-emerald-700" },
  { icon: PhoneCall, tag: "Follow-up", title: "Pastor Emeka called Tobi", meta: "Step 2 of 4 done · 2 min ago", tint: "bg-sky-50 text-sky-700" },
  { icon: Cake, tag: "Birthday today", title: "Ngozi turns 30", meta: "Greeting ready on WhatsApp", tint: "bg-amber-50 text-amber-700" },
  { icon: HeartHandshake, tag: "Care", title: "Chidi missed 3 Sundays", meta: "Care team asked to reach out", tint: "bg-rose-50 text-rose-700" },
  { icon: HandHeart, tag: "Prayer", title: "New prayer request", meta: "Prayer team praying · 5 min ago", tint: "bg-violet-50 text-violet-700" },
  { icon: Users, tag: "Small group", title: "Funmi joined Lekki Home Fellowship", meta: "Welcome sent by her leader", tint: "bg-emerald-50 text-emerald-700" },
  { icon: UserPlus, tag: "New visitor", title: "Ibrahim & family scanned the QR", meta: "Assigned to Deaconess Joy", tint: "bg-emerald-50 text-emerald-700" },
  { icon: Cake, tag: "Anniversary", title: "Segun & Bisi · 10 years", meta: "Card from the pastor sent", tint: "bg-amber-50 text-amber-700" },
];

const EVERY = 4200;

function ActivityCard({ a, timed }: { a: Activity; timed?: boolean }) {
  const Icon = a.icon;
  return (
    <div className="relative overflow-hidden rounded-2xl border border-sand-200/80 bg-surface/90 p-3.5 text-left shadow-[0_18px_40px_-22px_rgb(15_20_18/0.45)] backdrop-blur-md">
      <div className="flex items-start gap-3">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl dark:!bg-white/10", a.tint)}>
          <Icon className="size-[18px]" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.08em] text-sand-500 uppercase">{a.tag}</p>
          <p className="mt-0.5 text-[14px] leading-snug font-medium text-ink">{a.title}</p>
          <p className="mt-0.5 text-[12px] text-sand-500">{a.meta}</p>
        </div>
      </div>
      {timed && <span className={cn(h.progress, "absolute inset-x-0 bottom-0 h-[2px] bg-emerald-500/50")} style={{ "--every": `${EVERY}ms` } as CSSProperties} />}
    </div>
  );
}

const SLOTS: { pos: string; depth: number; rot: number; bob: number; offset: number }[] = [
  { pos: "top-[300px] left-[calc(50%-610px)]", depth: 26, rot: -1, bob: 7, offset: 0 },
  { pos: "top-[470px] left-[calc(50%-560px)]", depth: 14, rot: 0.8, bob: 9, offset: 3 },
  { pos: "top-[330px] right-[calc(50%-610px)]", depth: 22, rot: 1, bob: 8, offset: 1 },
  { pos: "top-[480px] right-[calc(50%-570px)]", depth: 12, rot: -0.8, bob: 10, offset: 5 },
];

/** Four floating cards beside the headline on wide screens, each cycling through church activity. */
export function LiveActivity() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (reduced()) return;
    const id = setInterval(() => setTick((t) => t + 1), EVERY);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="pointer-events-none absolute inset-0 z-10 hidden min-[1260px]:block" aria-hidden>
      {SLOTS.map((s, i) => {
        // Slots change one at a time, in turn, so there's always something moving but never everything at once.
        const n = Math.floor((tick + (SLOTS.length - i)) / SLOTS.length);
        const a = ACTIVITY[(s.offset + n * 2) % ACTIVITY.length]!;
        return (
          <div key={i} className={cn(h.slot, s.pos)} style={{ "--depth": `${s.depth}px` } as CSSProperties}>
            <div className={h.bob} style={{ "--rot": `${s.rot}deg`, "--bob": `${s.bob}s`, "--delay": `${-i * 1.7}s` } as CSSProperties}>
              <div key={n} className={h.card} style={{ animationDelay: tick === 0 ? `${1200 + i * 250}ms` : "0ms" }}>
                <ActivityCard a={a} timed={(tick + SLOTS.length - i) % SLOTS.length === SLOTS.length - 1} />
              </div>
            </div>
          </div>
        );
      })}
      <p className="absolute top-[250px] left-[calc(50%-610px)] flex items-center gap-2 text-[11px] font-semibold tracking-[0.14em] text-emerald-700 uppercase">
        <span className={cn(h.live, "size-2 rounded-full bg-emerald-600")} /> A Sunday with KOIN
      </p>
    </div>
  );
}

/** The same activity as a moving strip, for phones and narrow screens. */
export function ActivityTicker({ className }: { className?: string }) {
  const items = [...ACTIVITY, ...ACTIVITY];
  return (
    <div className={cn(h.ticker, "overflow-hidden min-[1260px]:hidden", className)} aria-hidden>
      <div className={h.tickerTrack}>
        {items.map((a, i) => {
          const Icon = a.icon;
          return (
            <span key={i} className="mr-3 inline-flex items-center gap-2 rounded-full border border-sand-200 bg-surface/90 py-1.5 pr-4 pl-1.5 text-[13px] whitespace-nowrap text-sand-700 shadow-card">
              <span className={cn("grid size-6 place-items-center rounded-full dark:!bg-white/10", a.tint)}>
                <Icon className="size-3.5" />
              </span>
              <span className="font-medium text-ink">{a.tag}</span> · {a.title}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export const sheen = h.sheen;
