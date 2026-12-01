import { ArrowRight, Database, EyeOff, FileClock, KeyRound, Lock, ServerCog } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { KoinMark } from "@/components/brand/logo";
import { Constellation, Gathering, LightField } from "@/components/marketing/art";
import {
  AttentionFragment,
  JourneyFragment,
  PathwayFragment,
  PrayerCardFragment,
  PrayerFlowFragment,
  RolesFragment,
  TaskFragment,
  TemplateList,
  TenantsFragment,
  WhatsAppFragment,
} from "@/components/marketing/fragments";
import { Marquee } from "@/components/marketing/marquee";
import { CountUp, Parallax, Reveal } from "@/components/marketing/motion";
import m from "@/components/marketing/motion.module.css";
import { Photo } from "@/components/marketing/photo";
import { PhoneShot, Screenshot, ShotCrop } from "@/components/marketing/screenshot";
import { Container, Display, Eyebrow, Lede } from "@/components/marketing/section";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: { absolute: "KOIN — Know your people. Care for them better." },
  description:
    "KOIN brings follow-up, discipleship, pastoral care, prayer and church communication into one intentional connection platform. Built by Grove Connect.",
};

const SCATTERED = [
  ["Attendance", "in a spreadsheet"],
  ["Visitor cards", "in a drawer"],
  ["Prayer requests", "in a WhatsApp group"],
  ["Follow-up", "in someone's memory"],
  ["Pastoral notes", "in a notebook"],
  ["Discipleship", "on a class register"],
];

const JOURNEY = ["Visitor", "Follow-up", "Connection", "Discipleship", "Care", "Community", "Service", "Growth"];

const MARQUEE_A = ["Follow-up journeys", "Who needs attention?", "Private pastoral notes", "Prayer team inbox", "Answered prayers", "Discipleship pathways", "Mentors", "Group attendance", "WhatsApp templates", "QR connect cards"];
const MARQUEE_B = ["Pastor", "Follow-Up Leader", "Care Team", "Prayer Team", "Discipleship Leader", "Group Leader", "Custom roles", "Audit log", "Every church isolated", "Built for phones"];

/** Real numbers from the Grace City Church demo workspace (fictional people, real product). */
const DEMO = [
  [1842, "people known by name"],
  [73, "visitors on a journey"],
  [34, "prayer requests carried"],
  [12, "care cases, none forgotten"],
  [8, "discipleship pathways"],
  [42, "small groups"],
] as const;

function Words({ text, start = 0, className }: { text: string; start?: number; className?: string }) {
  return (
    <>
      {text.split(" ").map((w, i) => (
        <span key={i}>
          <span className={cn(m.word, className)} style={{ "--i": start + i } as CSSProperties}>
            {w}
          </span>{" "}
        </span>
      ))}
    </>
  );
}

function Chip({ children, dark }: { children: string; dark?: boolean }) {
  return (
    <span
      className={cn(
        "flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-[14px] whitespace-nowrap",
        dark ? "border-ivory/15 bg-ivory/[0.04] text-ivory/85" : "border-sand-200 bg-surface text-sand-700 shadow-card",
      )}
    >
      <KoinMark className={cn("size-3.5", dark ? "text-emerald-300" : "text-emerald-600")} />
      {children}
    </span>
  );
}

export default function HomePage() {
  return (
    <>
      {/* ── Hero ───────────────────────────────────────── */}
      <section className="relative overflow-hidden">
        <LightField className="-top-40 right-[-10%] size-[720px]" />
        <LightField className="top-[340px] -left-60 size-[520px] [animation-delay:-6s]" />
        <Container className="relative grid items-center gap-10 pt-14 pb-12 sm:pt-20 lg:grid-cols-[1.25fr_1fr] lg:pb-20">
          <div className="max-w-3xl">
            <div className={m.fadeUp}>
              <Eyebrow>Church connection, made intentional</Eyebrow>
            </div>
            <h1 className="mt-6 font-serif text-[52px] leading-[0.98] tracking-[-0.02em] sm:text-[84px] lg:text-[92px]">
              <Words text="Know your people." />
              <br />
              <em className="text-emerald-700">
                <Words text="Care for them better." start={3} />
              </em>
            </h1>
            <div className={m.fadeUp} style={{ "--delay": "700ms" } as CSSProperties}>
              <Lede className="mt-8 text-[18px] sm:text-[20px]">
                KOIN brings follow-up, discipleship, pastoral care, prayer and church communication into one intentional connection platform.
              </Lede>
              <div className="mt-10 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg" variant="dark" className="group">
                  <Link href="/signup">
                    Start with KOIN <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </Button>
                <Button asChild size="lg" variant="secondary">
                  <Link href="#how">See how it works</Link>
                </Button>
              </div>
            </div>
          </div>
          <div className="relative mx-auto hidden w-full max-w-[520px] lg:block">
            <Gathering className="w-full" />
          </div>
        </Container>

        {/* Product stack: real screens, layered with depth */}
        <Container className="relative pb-20 sm:pb-28">
          <div className={m.fadeUp} style={{ "--delay": "900ms" } as CSSProperties}>
            <div className="relative">
              <Parallax speed={0.04}>
                <Screenshot name="dashboard" alt="The KOIN overview: what needs your attention this week" label="Grace City Church" priority />
              </Parallax>
              <Parallax speed={0.05} className="absolute -bottom-14 -left-3 hidden w-[200px] md:block lg:-left-12 lg:w-[240px]">
                <div className={m.float}>
                  <PhoneShot name="mobile-dashboard" alt="KOIN on a phone" className="rotate-[-4deg]" />
                </div>
              </Parallax>
              <Parallax speed={0.06} className="absolute -right-4 -bottom-20 hidden w-[40%] lg:block xl:-right-12">
                <div className={m.floatSlow} style={{ "--delay": "-2s" } as CSSProperties}>
                  <ShotCrop name="dashboard" alt="Attention needed: overdue follow-ups and uncontacted visitors" x={290} y={430} w={736} h={262} className="rotate-[1.5deg]" />
                </div>
              </Parallax>
            </div>
          </div>
        </Container>
      </section>

      {/* ── Marquee ────────────────────────────────────── */}
      <section aria-label="What KOIN includes" className="flex flex-col gap-3 border-y border-sand-200 bg-ivory-deep/50 py-6">
        <Marquee duration={60}>
          {MARQUEE_A.map((t) => (
            <Chip key={t}>{t}</Chip>
          ))}
        </Marquee>
        <Marquee duration={70} reverse>
          {MARQUEE_B.map((t) => (
            <Chip key={t}>{t}</Chip>
          ))}
        </Marquee>
      </section>

      {/* ── Philosophy + people ───────────────────────── */}
      <section>
        <Container className="py-20 sm:py-28">
          <Reveal className="mx-auto max-w-4xl text-center">
            <KoinMark className="mx-auto size-9 text-emerald-600" />
            <p className="mt-8 font-serif text-[40px] leading-[1.05] sm:text-[64px]">
              Don&apos;t just count people. <em className="text-emerald-700">Know people.</em>
            </p>
            <p className="mx-auto mt-6 max-w-xl text-[17px] text-sand-600">
              Behind every name in your church is a story — a first visit, a hard season, a new beginning. KOIN is relationship infrastructure built
              around those stories.
            </p>
          </Reveal>
          <div className="mt-14 grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-12 lg:grid-rows-[260px_260px]">
            <Reveal className="col-span-2 lg:col-span-6 lg:row-span-2">
              <Photo
                name="friends-laughing"
                alt="Five friends laughing together on a city street"
                className="h-72 sm:h-96 lg:h-full"
                sizes="(min-width: 1024px) 50vw, 100vw"
                caption={<>The visitor who came back — and brought her friends.</>}
              />
            </Reveal>
            <Reveal delay={120} className="lg:col-span-3 lg:row-span-2">
              <Photo
                name="women-gathering"
                alt="Women in vibrant African attire smiling together at a gathering"
                className="h-72 sm:h-96 lg:h-full"
                position="center 30%"
                sizes="(min-width: 1024px) 25vw, 50vw"
                caption={<>A fellowship that keeps showing up for each other.</>}
              />
            </Reveal>
            <Reveal delay={200} className="lg:col-span-3">
              <Photo name="generations" alt="An elderly man and a young man sitting together, smiling" className="h-72 sm:h-96 lg:h-full" position="center 35%" sizes="(min-width: 1024px) 25vw, 50vw" caption={<>Mentors walking with the next generation.</>} />
            </Reveal>
            <Reveal delay={280} className="hidden lg:col-span-3 lg:block">
              <Photo name="family-dinner" alt="A family sharing dinner and celebrating together" className="h-full" sizes="25vw" caption={<>Families held by a church that notices.</>} />
            </Reveal>
          </div>
          <p className="mt-4 text-right text-[12px] text-sand-400">Photography: Pexels. Illustrative only.</p>
        </Container>
      </section>

      {/* ── Problem ────────────────────────────────────── */}
      <section className="border-t border-sand-200">
        <Container className="grid gap-12 py-24 sm:py-32 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
          <Reveal>
            <Eyebrow>The problem</Eyebrow>
            <Display className="mt-6">
              Churches have people. <em className="text-sand-500">But their care systems are scattered.</em>
            </Display>
            <Lede className="mt-6">
              A visitor fills in a card on Sunday. By Thursday, nobody is sure who was meant to call. Somewhere, a prayer request scrolls out of sight. No one
              means for it to happen — the tools just don&apos;t talk to each other.
            </Lede>
          </Reveal>
          <Reveal as="ul" variant="scale" className="grid content-center gap-px overflow-hidden rounded-xl border border-sand-200 bg-sand-200 sm:grid-cols-2">
            {SCATTERED.map(([what, where], i) => (
              <li
                key={what}
                className={cn("bg-ivory p-6 transition-transform", i % 2 ? "sm:translate-y-0" : "")}
                style={{ transitionDelay: `${i * 60}ms` }}
              >
                <p className="text-[15px] font-semibold">{what}</p>
                <p className="mt-1 font-serif text-xl italic text-sand-500">{where}</p>
              </li>
            ))}
          </Reveal>
        </Container>
        <Reveal variant="fade" className="pb-10">
          <Constellation className="h-28 opacity-80 sm:h-40" />
          <p className="mt-2 text-center text-[13px] text-sand-500">KOIN connects the pieces — and the people behind them.</p>
        </Reveal>
      </section>

      {/* ── Product / journey ──────────────────────────── */}
      <section id="product" className="theme-light relative scroll-mt-16 overflow-hidden bg-ink text-ivory">
        <LightField strength="strong" className="-right-40 -bottom-60 size-[640px]" />
        <Container className="relative py-24 sm:py-32" id="how">
          <Reveal>
            <Eyebrow tone="light">One connected platform</Eyebrow>
            <Display className="mt-6 max-w-4xl">
              Every person, every step — <em className="text-emerald-200">held in one place.</em>
            </Display>
            <p className="mt-6 max-w-2xl text-[18px] leading-relaxed text-ivory/65">
              KOIN unifies the Church Follow-Up Engine, Discipleship OS, Church Care, WhatsApp communication and a Prayer Request Network — so the journey from
              first visit to faithful service is something your team can actually see.
            </p>
          </Reveal>
          <Reveal as="ol" className="mt-14 flex flex-wrap items-center gap-x-3 gap-y-4">
            {JOURNEY.map((j, i) => (
              <li key={j} className="flex items-center gap-3">
                <span
                  className={cn("rounded-full border border-ivory/15 bg-ivory/[0.04] px-4 py-2 text-[14px] text-ivory/70", m.stageDark)}
                  style={{ "--i": i } as CSSProperties}
                >
                  {j}
                </span>
                {i < JOURNEY.length - 1 && <ArrowRight className="size-4 text-emerald-300/60" aria-hidden />}
              </li>
            ))}
          </Reveal>
          <div className="mt-16 grid gap-6 md:grid-cols-3">
            {[
              ["Who is new?", "Who needs follow-up?", "Who should I contact?"],
              ["Who needs care?", "Who needs prayer?", "What requires my attention?"],
              ["Who is growing?", "Who is serving?", "Who is becoming disconnected?"],
            ].map((qs, i) => (
              <Reveal as="ul" key={i} delay={i * 120} className="flex flex-col gap-3 border-t border-ivory/10 pt-6">
                {qs.map((q) => (
                  <li key={q} className="font-serif text-[26px] leading-tight text-ivory/90">
                    {q}
                  </li>
                ))}
              </Reveal>
            ))}
          </div>
          <Reveal variant="scale" className="mt-20">
            <Screenshot name="people" alt="The KOIN people directory" label="People · 1,842 people" />
          </Reveal>
        </Container>
      </section>

      {/* ── Demo numbers ───────────────────────────────── */}
      <section aria-labelledby="demo-numbers">
        <Container className="py-20 sm:py-24">
          <Reveal className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <Eyebrow>One church, fully known</Eyebrow>
              <h2 id="demo-numbers" className="mt-5 max-w-2xl font-serif text-[36px] leading-[1.05] sm:text-[48px]">
                What a single KOIN workspace <em className="text-emerald-700">holds together.</em>
              </h2>
            </div>
            <p className="max-w-xs text-[13px] text-sand-500">From our Grace City Church demo — fictional people, real product.</p>
          </Reveal>
          <Reveal as="ul" className="mt-12 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-sand-200 bg-sand-200 sm:grid-cols-3 lg:grid-cols-6">
            {DEMO.map(([n, l]) => (
              <li key={l} className="bg-ivory p-6">
                <CountUp value={n} className="font-serif text-[44px] leading-none text-ink" />
                <p className="mt-3 text-[13px] text-sand-600">{l}</p>
              </li>
            ))}
          </Reveal>
        </Container>
      </section>

      {/* ── Follow-up ──────────────────────────────────── */}
      <section id="follow-up" className="scroll-mt-16 border-t border-sand-200">
        <Container className="grid items-center gap-14 py-24 sm:py-32 lg:grid-cols-2 lg:gap-20">
          <Reveal>
            <Eyebrow>Follow-Up Engine</Eyebrow>
            <Display className="mt-6">
              Follow every <em className="text-emerald-700">connection.</em>
            </Display>
            <Lede className="mt-6">
              Visitors arrive by connect card, QR code, events or your website. KOIN assigns a follow-up officer, sends a welcome, creates the first task and
              tells a leader if anything goes overdue — automatically.
            </Lede>
            <ul className="mt-8 flex flex-col gap-3 text-[15px] text-sand-700">
              {[
                "A journey your church can rename and reorder",
                "Round-robin assignment so nobody carries it alone",
                "Overdue alerts to the officer and their leader",
                "Every touchpoint recorded on the person's timeline",
              ].map((t) => (
                <li key={t} className="flex gap-3">
                  <KoinMark className="mt-1 size-3.5 text-emerald-600" />
                  {t}
                </li>
              ))}
            </ul>
            <Photo
              name="welcome"
              alt="Two friends smiling and greeting each other outdoors"
              className="mt-10 h-56 sm:h-64"
              position="center 30%"
              caption={<>Every first visit is the beginning of someone&apos;s story.</>}
            />
          </Reveal>
          <Reveal className="flex flex-col gap-4">
            <JourneyFragment />
            <div className={cn("sm:ml-12", m.lift)}>
              <TaskFragment />
            </div>
          </Reveal>
        </Container>
        <Container className="pb-24 sm:pb-32">
          <Reveal variant="scale">
            <ShotCrop name="follow-up" alt="The real follow-up journey board in KOIN" x={276} y={84} w={1164} h={620} frame="browser" />
          </Reveal>
        </Container>
      </section>

      {/* ── Care ───────────────────────────────────────── */}
      <section id="care" className="scroll-mt-16 border-y border-sand-200 bg-sand-100/60">
        <Container className="grid items-center gap-14 py-24 sm:py-32 lg:grid-cols-[1.05fr_1fr] lg:gap-20">
          <Reveal className="relative order-2 lg:order-1">
            <div className="sm:pb-40">
              <Photo name="family-breakfast" alt="A young family sharing breakfast at home" className="h-80 sm:h-[460px] sm:w-[82%]" position="center 40%" />
            </div>
            <div className={cn("relative -mt-16 px-4 sm:absolute sm:right-0 sm:bottom-0 sm:mt-0 sm:w-[68%] sm:px-0", m.float)}>
              <AttentionFragment />
            </div>
          </Reveal>
          <Reveal className="order-1 lg:order-2">
            <Eyebrow>Care · Who needs attention?</Eyebrow>
            <Display className="mt-6">
              Never lose track of someone who <em className="text-emerald-700">needs care.</em>
            </Display>
            <Lede className="mt-6">
              KOIN gently surfaces the people who may need a human touch — an uncontacted visitor, a member whose recent engagement has changed, a care case
              past its next step.
            </Lede>
            <p className="mt-6 border-l-2 border-emerald-600 pl-4 font-serif text-xl italic text-sand-700">
              It assists pastoral judgment. It never replaces it — and it never scores anyone&apos;s spiritual life.
            </p>
          </Reveal>
        </Container>
      </section>

      {/* ── Pull quote ─────────────────────────────────── */}
      <section className="relative overflow-hidden bg-[#0b2a21] text-white">
        <Photo name="family-dinner" alt="" className="!absolute inset-0 !rounded-none !shadow-none" sizes="100vw" rounded="" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#082019]/95 via-[#0b2a21]/85 to-[#0b2a21]/70" aria-hidden />
        <Container className="relative py-24 sm:py-28">
          <Reveal className="mx-auto max-w-4xl text-center">
            <p className="font-serif text-[32px] leading-[1.15] sm:text-[48px]">
              &ldquo;Simple enough for a volunteer. Powerful enough for a pastor. Structured enough for an administrator.
              <em className="text-[#a9cdb9]"> Secure enough for what people share in confidence.</em>&rdquo;
            </p>
            <p className="mt-8 text-[13px] tracking-[0.16em] text-white/60 uppercase">The KOIN design principle</p>
          </Reveal>
        </Container>
      </section>

      {/* ── Discipleship ───────────────────────────────── */}
      <section id="discipleship" className="scroll-mt-16">
        <Container className="grid items-center gap-14 py-24 sm:py-32 lg:grid-cols-2 lg:gap-20">
          <Reveal>
            <Eyebrow>Discipleship OS</Eyebrow>
            <Display className="mt-6">
              Turn new believers into <em className="text-emerald-700">intentional journeys.</em>
            </Display>
            <Lede className="mt-6">
              Build pathways with weekly steps, resources and classes. Pair participants with mentors, record progress, and notice who hasn&apos;t moved in a
              while so someone can check in.
            </Lede>
            <p className="mt-6 text-[14px] text-sand-500">
              Progress is an organisational tool for walking alongside people — not a measure of anyone&apos;s relationship with God.
            </p>
          </Reveal>
          <Reveal className="relative">
            <Photo name="bible-study" alt="A small group reading the Bible together in a living room" className="h-72 sm:h-[420px]" />
            <div className={cn("relative -mt-24 px-4 sm:absolute sm:-bottom-16 sm:-left-10 sm:mt-0 sm:w-[78%] sm:px-0", m.lift)}>
              <PathwayFragment />
            </div>
          </Reveal>
        </Container>
        <Container className="pb-24 sm:pb-32">
          <Reveal variant="scale">
            <ShotCrop name="discipleship" alt="Discipleship overview with pathways and people who may need encouragement" x={276} y={60} w={1164} h={620} frame="browser" />
          </Reveal>
        </Container>
      </section>

      {/* ── Prayer ─────────────────────────────────────── */}
      <section id="prayer" className="relative scroll-mt-16 overflow-hidden bg-ivory-deep/60">
        <LightField className="-top-40 -right-40 size-[520px]" />
        <Container className="relative py-24 sm:py-32">
          <div className="grid items-center gap-12 lg:grid-cols-[1.1fr_1fr] lg:gap-20">
            <Reveal>
              <Eyebrow>Prayer Request Network</Eyebrow>
              <Display className="mt-6">
                Give your prayer team a place to serve <em className="text-emerald-700">with clarity.</em>
              </Display>
              <Lede className="mt-6">
                Requests arrive from your prayer form, QR code or team. Assign them to the prayer team, a pastor or a specific leader. Mark &ldquo;Prayed&rdquo;.
                Celebrate answered prayer with a testimony history.
              </Lede>
              <ul className="mt-8 grid grid-cols-2 gap-3 text-[14px]">
                {[
                  ["Private", "Only authorised leaders"],
                  ["Team", "The prayer team"],
                  ["Community", "The wider church team"],
                  ["Anonymous", "Shared without identity"],
                ].map(([k, v]) => (
                  <li key={k} className={cn("rounded-lg border border-sand-200 bg-ivory p-4", m.lift)}>
                    <p className="font-semibold">{k}</p>
                    <p className="mt-0.5 text-sand-500">{v}</p>
                  </li>
                ))}
              </ul>
            </Reveal>
            <Reveal className="relative flex items-center justify-center gap-6">
              <Photo name="prayer" alt="A woman praying quietly with her eyes closed" className="h-[420px] w-full sm:h-[520px] sm:w-[70%]" position="center 30%" />
              <div className={cn("absolute right-0 -bottom-10 w-[78%] sm:w-[52%]", m.floatSlow)}>
                <PrayerCardFragment />
              </div>
            </Reveal>
          </div>
          <Reveal className="mt-16">
            <PrayerFlowFragment />
          </Reveal>
        </Container>
      </section>

      {/* ── WhatsApp ───────────────────────────────────── */}
      <section id="whatsapp" className="theme-light relative scroll-mt-16 overflow-hidden bg-ink text-ivory">
        <LightField strength="strong" className="-top-60 -left-40 size-[560px]" />
        <Container className="relative grid items-center gap-14 py-24 sm:py-32 lg:grid-cols-2 lg:gap-20">
          <Reveal>
            <Eyebrow tone="light">WhatsApp OS</Eyebrow>
            <Display className="mt-6">
              Bring church communication closer to <em className="text-emerald-200">the people who need it.</em>
            </Display>
            <p className="mt-6 max-w-xl text-[18px] leading-relaxed text-ivory/65">
              Your church already lives on WhatsApp. Connect your WhatsApp Business account and KOIN sends welcomes, check-ins, prayer confirmations and
              reminders from templates — with every message kept on the person&apos;s history.
            </p>
            <div className="mt-8">
              <TemplateList />
            </div>
            <p className="mt-6 text-[13px] text-ivory/45">
              Uses the official WhatsApp Cloud API with your own Business account. Credentials are encrypted and never leave the server. Until you connect,
              KOIN clearly marks messages as not sent — it never pretends.
            </p>
          </Reveal>
          <Reveal variant="scale" className={cn("mx-auto w-full max-w-md", m.float)}>
            <WhatsAppFragment />
          </Reveal>
        </Container>
      </section>

      {/* ── Permissions ────────────────────────────────── */}
      <section id="permissions" className="scroll-mt-16">
        <Container className="grid items-center gap-14 py-24 sm:py-32 lg:grid-cols-2 lg:gap-20">
          <Reveal className="order-2 lg:order-1">
            <RolesFragment />
          </Reveal>
          <Reveal className="order-1 lg:order-2">
            <Eyebrow>Controlled team access</Eyebrow>
            <Display className="mt-6">
              The right people see <em className="text-emerald-700">the right things.</em>
            </Display>
            <Lede className="mt-6">
              Start from built-in roles — Pastor, Follow-Up Leader, Care Team, Prayer Team, Discipleship Leader, Group Leader — then grant or revoke individual
              permissions, or create roles of your own.
            </Lede>
            <p className="mt-6 text-[15px] text-sand-600">
              A follow-up volunteer can welcome visitors without ever seeing a pastoral note. A group leader sees their group — not the whole church.
            </p>
          </Reveal>
        </Container>
      </section>

      {/* ── Multi-church ───────────────────────────────── */}
      <section id="multi-church" className="theme-light relative scroll-mt-16 overflow-hidden bg-ink-soft text-ivory">
        <Container className="relative py-24 sm:py-32">
          <Reveal className="max-w-3xl">
            <Eyebrow tone="light">Built for many churches</Eyebrow>
            <Display className="mt-6">
              Every church, its own <em className="text-emerald-200">private workspace.</em>
            </Display>
            <p className="mt-6 text-[18px] leading-relaxed text-ivory/65">
              From a church plant to a network of campuses, each church operates independently on KOIN — its own people, team, roles and settings. One person can
              serve in more than one church and switch between them.
            </p>
          </Reveal>
          <Reveal className="mt-14">
            <TenantsFragment />
          </Reveal>
        </Container>
      </section>

      {/* ── Security ───────────────────────────────────── */}
      <section id="security" className="scroll-mt-16">
        <Container className="py-24 sm:py-32">
          <div className="grid gap-10 lg:grid-cols-[1fr_1.4fr] lg:gap-20">
            <Reveal>
              <Eyebrow>Privacy & security</Eyebrow>
              <Display className="mt-6">
                Pastoral information is <em className="text-emerald-700">sacred.</em> We treat it that way.
              </Display>
              <Link href="/security" className="mt-8 inline-flex items-center gap-2 text-[15px] font-medium text-emerald-700 hover:underline">
                How KOIN protects your church <ArrowRight className="size-4" />
              </Link>
            </Reveal>
            <Reveal as="ul" className="grid gap-px overflow-hidden rounded-xl border border-sand-200 bg-sand-200 sm:grid-cols-2">
              {[
                [Database, "Isolated at the database", "Row-Level Security in Postgres means one church's records can't be read from another church's session — even by a buggy query."],
                [ServerCog, "Checked on the server", "Every page, action and API call verifies membership and permission on the server. Hiding a button is never the security."],
                [EyeOff, "Private pastoral notes", "Without the right permission, private notes are excluded from responses, search, exports and reports — not just hidden."],
                [FileClock, "A complete audit log", "Sign-ins, role and permission changes, exports and access to sensitive notes are recorded."],
                [KeyRound, "Encrypted credentials", "Integration tokens are encrypted at rest with AES-256-GCM and never sent to the browser."],
                [Lock, "Careful by default", "Hashed passwords and sessions, rate-limited sign-in and public forms, strict security headers."],
              ].map(([Icon, title, body]) => {
                const I = Icon as typeof Lock;
                return (
                  <li key={title as string} className="group bg-ivory p-6 transition-colors hover:bg-surface">
                    <I className="size-5 text-emerald-600 transition-transform group-hover:scale-110" strokeWidth={1.8} />
                    <p className="mt-4 text-[15px] font-semibold">{title as string}</p>
                    <p className="mt-1.5 text-[14px] leading-relaxed text-sand-600">{body as string}</p>
                  </li>
                );
              })}
            </Reveal>
          </div>
        </Container>
      </section>

      {/* ── Product preview ────────────────────────────── */}
      <section className="border-t border-sand-200 bg-sand-100/60">
        <Container className="py-24 sm:py-32">
          <Reveal className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-end">
            <div>
              <Eyebrow>The real product</Eyebrow>
              <Display className="mt-6 max-w-3xl">
                Calm on a laptop. <em className="text-emerald-700">Comfortable on a phone.</em>
              </Display>
            </div>
            <p className="max-w-sm text-[15px] text-sand-600">These are screens from KOIN itself, with fictional demo data — not mockups.</p>
          </Reveal>
          <div className="mt-14 grid gap-6 lg:grid-cols-2">
            {[
              ["profile", "A person's profile in KOIN with overview and activity timeline", "People · Sarah Johnson"],
              ["follow-up", "The follow-up journey board", "Follow-Up"],
              ["prayer", "The prayer inbox", "Prayer"],
              ["care", "Care cases ordered by priority", "Care"],
            ].map(([name, alt, label], i) => (
              <Reveal key={name} delay={(i % 2) * 120} className={m.lift}>
                <Screenshot name={name!} alt={alt!} label={label} />
              </Reveal>
            ))}
          </div>
          <Reveal className="mt-14 flex justify-center gap-4 sm:gap-8">
            <PhoneShot name="mobile-dashboard" alt="KOIN overview on a phone" className={cn("w-[31%] max-w-[240px]", m.float)} />
            <PhoneShot name="mobile-follow-up" alt="Follow-up on a phone" className={cn("mt-14 w-[31%] max-w-[240px]", m.floatSlow)} />
            <PhoneShot name="mobile-prayer" alt="Prayer on a phone" className={cn("w-[31%] max-w-[240px]", m.float)} />
          </Reveal>
        </Container>
      </section>

      {/* ── CTA ────────────────────────────────────────── */}
      <section className="theme-light relative overflow-hidden bg-ink text-ivory">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(50%_70%_at_50%_100%,rgb(28_111_81/0.45),transparent_70%)]" aria-hidden />
        <Container className="relative flex flex-col items-center py-24 text-center sm:py-32">
          <Reveal variant="scale" className="w-[260px] sm:w-[340px]">
            <Gathering tone="dark" className="w-full" />
          </Reveal>
          <Reveal>
            <h2 className="mt-4 max-w-3xl font-serif text-[48px] leading-[1] sm:text-[80px]">
              Help your church care <em className="text-emerald-200">intentionally.</em>
            </h2>
            <p className="mx-auto mt-6 max-w-lg text-[17px] text-ivory/65">Set up your church in minutes. Free for church plants getting started.</p>
            <div className="mt-10 flex flex-col justify-center gap-3 sm:flex-row">
              <Button asChild size="lg" className="group bg-ivory text-ink hover:bg-surface">
                <Link href="/signup">
                  Start with KOIN <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
                </Link>
              </Button>
              <Button asChild size="lg" variant="ghost" className="text-ivory hover:bg-ivory/10 hover:text-ivory">
                <Link href="/pricing">See pricing</Link>
              </Button>
            </div>
          </Reveal>
        </Container>
      </section>
    </>
  );
}
