"use client";
import { ArrowRight, Check, CheckCheck, Flame, HeartHandshake, Lock, MessageCircle, QrCode, Route, Sprout, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Photo } from "@/components/marketing/photo";
import { DEFAULT_PATHWAY } from "@/lib/constants";
import { cn } from "@/lib/utils";
import s from "./story.module.css";

type Beat = {
  when: string;
  title: string;
  body: string;
  feature: { label: string; href: string; icon: typeof Route };
  photo: { name: string; alt: string; position?: string };
  card: ReactNode;
};

const Mini = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cn("rounded-xl border border-sand-200 bg-surface p-4 text-ink shadow-[0_24px_50px_-20px_rgb(15_20_18/0.45)]", className)}>{children}</div>
);

const BEATS: Beat[] = [
  {
    when: "Sunday",
    title: "She’s seen.",
    body: "Ada scans the QR code on her seat and fills in a connect card on her phone. She arrives in KOIN as a new visitor — no paper card left in a tray until Thursday.",
    feature: { label: "Connect cards & QR", href: "/features#follow-up", icon: QrCode },
    photo: { name: "church-greeting", alt: "A congregation greeting one another during a church service", position: "center 40%" },
    card: (
      <Mini className="w-[250px]">
        <p className="text-[11px] font-semibold tracking-[0.12em] text-sand-500 uppercase">New visitor</p>
        <p className="mt-1 text-[16px] font-semibold">Ada Okafor</p>
        <p className="mt-2 flex items-center gap-2 text-[13px] text-sand-600">
          <span className="grid size-4 place-items-center rounded-full bg-emerald-600 text-white">
            <Check className="size-3" />
          </span>
          First time with us · prefers WhatsApp
        </p>
      </Mini>
    ),
  },
  {
    when: "Monday",
    title: "She’s welcomed.",
    body: "KOIN gives Ada a follow-up officer, sends a warm welcome on WhatsApp and puts a first task on Ruth’s list. If no one gets to it, it’s flagged — not forgotten.",
    feature: { label: "Follow-up & WhatsApp", href: "/features#whatsapp", icon: MessageCircle },
    photo: { name: "welcome", alt: "Two women smiling as they greet each other outdoors", position: "center 30%" },
    card: (
      <div className="w-[280px] overflow-hidden rounded-xl border border-sand-200 bg-[#efeae0] shadow-[0_24px_50px_-20px_rgb(15_20_18/0.45)] dark:bg-[#111815]">
        <div className="flex items-center gap-2 bg-[#0b4a3a] px-3 py-2 text-[12px] font-semibold text-white">
          <MessageCircle className="size-4" /> Ruth · Grace City Church
        </div>
        <p className="m-3 ml-8 rounded-lg rounded-br-sm bg-[#dcf3dc] px-3 py-2 text-[13px] leading-snug text-[#0f1412] dark:bg-[#154a37] dark:text-[#eceee9]">
          Hi Ada! So good to have you with us on Sunday. Could I buy you a coffee this week?
          <span className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[#5d584c] dark:text-[#a9b0ab]">
            10:02 <CheckCheck className="size-3 text-[#2d6390] dark:text-[#85b5e2]" />
          </span>
        </p>
      </div>
    ),
  },
  {
    when: "Week three",
    title: "She finds her people.",
    body: "Ada joins a Tuesday home group. Her leader takes attendance in seconds, so the church knows who’s there — and who isn’t.",
    feature: { label: "Groups", href: "/features", icon: Users },
    photo: { name: "women-gathering", alt: "Women in vibrant African attire smiling together at a gathering", position: "center 30%" },
    card: (
      <Mini className="w-[260px]">
        <p className="text-[11px] font-semibold tracking-[0.12em] text-sand-500 uppercase">Tuesday Home Group</p>
        <div className="mt-2.5 flex items-center justify-between">
          <div className="flex -space-x-2">
            {["A", "F", "J", "K", "T", "E"].map((l, i) => (
              <span
                key={l}
                className="grid size-8 place-items-center rounded-full text-[12px] font-semibold ring-2 ring-surface"
                style={i === 0 ? { background: "#c98a2b", color: "white" } : { background: `hsl(${i * 47} 40% 84%)`, color: `hsl(${i * 47} 40% 22%)` }}
              >
                {l}
              </span>
            ))}
          </div>
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">8 present</span>
        </div>
      </Mini>
    ),
  },
  {
    when: "Month two",
    title: "She grows.",
    body: `She walks ${DEFAULT_PATHWAY.name}, a six-week discipleship pathway, with a mentor beside her. If she stalls, her mentor gets a gentle nudge.`,
    feature: { label: "Discipleship pathways", href: "/features#discipleship", icon: Sprout },
    photo: { name: "bible-study", alt: "A small group studying the Bible together around a table", position: "center 40%" },
    card: (
      <Mini className="w-[270px]">
        <div className="flex items-center justify-between">
          <p className="text-[14px] font-semibold">{DEFAULT_PATHWAY.name}</p>
          <span className="text-[12px] text-sand-500 tabular-nums">Week 4 of 6</span>
        </div>
        <div className="mt-3 flex gap-1">
          {DEFAULT_PATHWAY.steps.map((st, i) => (
            <span key={st} className={cn("h-1.5 flex-1 rounded-full", i < 4 ? "bg-emerald-600" : "bg-sand-200")} />
          ))}
        </div>
        <p className="mt-2.5 text-[12px] text-sand-600">Mentor · Grace A.</p>
      </Mini>
    ),
  },
  {
    when: "Month eight",
    title: "When life gets hard, she’s carried.",
    body: "Ada misses three Sundays. Her pastor sees it under “needs attention”. The care team reaches out — their notes stay private — and the prayer team prays with her.",
    feature: { label: "Care & prayer", href: "/features#care", icon: HeartHandshake },
    photo: { name: "prayer", alt: "A woman praying with her eyes closed", position: "center 35%" },
    card: (
      <Mini className="w-[280px]">
        <p className="text-[11px] font-semibold tracking-[0.12em] text-sand-500 uppercase">Needs attention</p>
        <div className="mt-2 flex gap-3">
          <span className="w-1 shrink-0 rounded-full bg-warning" />
          <div>
            <p className="text-[14px] font-semibold">Ada Okafor</p>
            <p className="text-[12px] text-sand-600">Missed three Sundays · care case opened</p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-sand-100 pt-2.5 text-[12px] text-sand-600">
          <span className="inline-flex items-center gap-1.5">
            <Flame className="size-3.5 text-emerald-600" /> 12 praying
          </span>
          <span className="inline-flex items-center gap-1">
            <Lock className="size-3" /> Private notes
          </span>
        </div>
      </Mini>
    ),
  },
  {
    when: "Year two",
    title: "She welcomes the next one.",
    body: "Ada now serves on the follow-up team. When Tobi visits for the first time, he’s assigned to her. The fellowship makes room for one more.",
    feature: { label: "Roles & permissions", href: "/features#permissions", icon: UserPlus },
    photo: { name: "friends-laughing", alt: "Five friends laughing together on a city street", position: "center 35%" },
    card: (
      <Mini className="w-[260px]">
        <p className="text-[11px] font-semibold tracking-[0.12em] text-sand-500 uppercase">Follow-up · new visitor</p>
        <p className="mt-1 text-[15px] font-semibold">Tobi · first visit today</p>
        <p className="mt-1.5 text-[12px] text-sand-600">
          Assigned to <span className="font-semibold text-[#b0711a] dark:text-[#ebb65f]">Ada</span>
        </p>
      </Mini>
    ),
  },
];

function Visual({ beat, className, active = true }: { beat: Beat; className?: string; active?: boolean }) {
  return (
    <div className={cn("relative", className)}>
      <Photo name={beat.photo.name} alt={beat.photo.alt} position={beat.photo.position} className="h-full w-full" sizes="(min-width: 1024px) 45vw, 100vw" />
      <div className={cn("absolute -bottom-5 left-4 sm:left-6", s.cardFloat, active && s.cardFloatIn)}>{beat.card}</div>
    </div>
  );
}

/**
 * Ada's journey through a church that uses KOIN. On large screens the picture
 * stays put while the chapters scroll past; a gold dot (Ada) travels down the
 * rail. On phones each chapter carries its own picture.
 */
export function Journey() {
  const [active, setActive] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const items = [...el.querySelectorAll<HTMLElement>("[data-beat]")];
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.beat));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    items.forEach((i) => io.observe(i));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const p = Math.max(0, Math.min(1, (window.innerHeight * 0.5 - r.top) / r.height));
      el.style.setProperty("--rail", p.toFixed(4));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    if (!reduced) window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div className="grid gap-10 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
      <div className="relative hidden lg:block">
        <div className="sticky top-24 h-[min(640px,calc(100dvh-8rem))]">
          {BEATS.map((b, i) => (
            <div
              key={b.when}
              className={cn("absolute inset-0 transition-[opacity,transform] duration-700 ease-out", i === active ? "opacity-100" : "pointer-events-none scale-[0.985] opacity-0")}
              aria-hidden={i !== active}
            >
              <Visual beat={b} className="h-full" active={i === active} />
            </div>
          ))}
          <div className="absolute top-4 right-4 flex gap-1.5 rounded-full bg-black/35 px-2.5 py-2 backdrop-blur-sm" aria-hidden>
            {BEATS.map((b, i) => (
              <span key={b.when} className={cn("h-1.5 rounded-full transition-all duration-500", i === active ? "w-5 bg-white" : "w-1.5 bg-white/50")} />
            ))}
          </div>
        </div>
      </div>

      <ol ref={list} className={cn("relative", s.rail)} style={{ "--rail": 0 } as CSSProperties}>
        {BEATS.map((b, i) => {
          const Icon = b.feature.icon;
          return (
            <li key={b.when} data-beat={i} className="pb-16 last:pb-0 lg:flex lg:min-h-[56vh] lg:flex-col lg:justify-center lg:pb-0">
              <Visual beat={b} className="mb-10 aspect-[4/3] lg:hidden" />
              <div className="relative pl-12 sm:pl-16">
                <span
                  className={cn(
                    "absolute -top-2 left-0 z-10 grid size-8 place-items-center rounded-full border text-[12px] font-semibold tabular-nums transition-colors duration-500 sm:left-2",
                    i <= active ? "border-emerald-600 bg-emerald-600 text-white dark:text-ink" : "border-sand-300 bg-ivory text-sand-500",
                  )}
                  aria-hidden
                >
                  {i + 1}
                </span>
                <p className="text-[12px] font-semibold tracking-[0.16em] text-emerald-700 uppercase">{b.when}</p>
                <h3 className="mt-3 font-serif text-[34px] leading-[1.02] sm:text-[44px]">{b.title}</h3>
                <p className="mt-4 max-w-md text-[16px] leading-relaxed text-sand-600 sm:text-[17px]">{b.body}</p>
                <Link
                  href={b.feature.href}
                  className="group mt-5 inline-flex w-fit items-center gap-2 rounded-full border border-sand-200 bg-surface px-3.5 py-1.5 text-[13px] font-medium text-ink transition-colors hover:border-emerald-300"
                >
                  <Icon className="size-4 text-emerald-600" strokeWidth={1.8} />
                  {b.feature.label}
                  <ArrowRight className="size-3.5 text-sand-400 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
