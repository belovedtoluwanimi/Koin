import { ArrowRight, Database, EyeOff, FileClock, Flame, HeartHandshake, Lock, MessagesSquare, Route, ShieldCheck, Sprout } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { KoinMark } from "@/components/brand/logo";
import { Gathering, LightField } from "@/components/marketing/art";
import { Parallax, Reveal } from "@/components/marketing/motion";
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

const FEATURES = [
  { icon: Route, title: "Follow every connection", body: "Visitors get a journey, an assigned follow-up officer, a welcome message and a first task — automatically.", href: "/features#follow-up" },
  { icon: HeartHandshake, title: "Never lose track of care", body: "Gently surfaces who may need a human touch, with private pastoral notes kept truly private.", href: "/features#care" },
  { icon: Sprout, title: "Intentional discipleship", body: "Pathways, classes and mentors, with a quiet nudge when someone hasn't moved in a while.", href: "/features#discipleship" },
  { icon: Flame, title: "A home for your prayer team", body: "Requests arrive, get assigned and prayed for — and answered prayers become testimonies.", href: "/features#prayer" },
  { icon: MessagesSquare, title: "WhatsApp-first communication", body: "Welcomes, check-ins and reminders from templates, kept on each person's history.", href: "/features#whatsapp" },
  { icon: ShieldCheck, title: "The right access for every role", body: "Pastors, follow-up teams, care and prayer teams each see exactly what their ministry needs.", href: "/features#permissions" },
];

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

      {/* ── What KOIN does ─────────────────────────────── */}
      <section className="border-t border-sand-200">
        <Container className="py-20 sm:py-28">
          <Reveal className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-end">
            <div>
              <Eyebrow>One connected platform</Eyebrow>
              <Display className="mt-6 max-w-3xl">
                Every person, every step — <em className="text-emerald-700">held in one place.</em>
              </Display>
            </div>
            <Link href="/features" className="inline-flex shrink-0 items-center gap-2 text-[15px] font-medium text-emerald-700 hover:underline">
              See all features <ArrowRight className="size-4" />
            </Link>
          </Reveal>
          <Reveal as="ul" className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, body, href }) => (
              <li key={title}>
                <Link href={href} className={cn("group flex h-full flex-col rounded-xl border border-sand-200 bg-surface p-6 shadow-card", m.lift)}>
                  <span className="grid size-10 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
                    <Icon className="size-5" strokeWidth={1.8} />
                  </span>
                  <h3 className="mt-5 text-[17px] font-semibold">{title}</h3>
                  <p className="mt-2 text-[14px] leading-relaxed text-sand-600">{body}</p>
                  <span className="mt-auto inline-flex items-center gap-1.5 pt-5 text-[13px] font-medium text-emerald-700">
                    Learn more <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
              </li>
            ))}
          </Reveal>
        </Container>
      </section>

      {/* ── Security (short) ───────────────────────────── */}
      <section id="security" className="scroll-mt-16 border-t border-sand-200 bg-sand-100/60">
        <Container className="grid items-center gap-10 py-20 sm:py-24 lg:grid-cols-[1fr_1.3fr] lg:gap-16">
          <Reveal>
            <Eyebrow>Privacy & security</Eyebrow>
            <Display className="mt-6">
              Pastoral information is <em className="text-emerald-700">sacred.</em>
            </Display>
            <Link href="/security" className="mt-8 inline-flex items-center gap-2 text-[15px] font-medium text-emerald-700 hover:underline">
              How KOIN protects your church <ArrowRight className="size-4" />
            </Link>
          </Reveal>
          <Reveal as="ul" className="grid gap-px overflow-hidden rounded-xl border border-sand-200 bg-sand-200 sm:grid-cols-3">
            {[
              [Database, "Every church isolated", "One church's records can never be read from another church's workspace."],
              [EyeOff, "Private notes stay private", "Pastoral notes are excluded from search, exports and reports for anyone without access."],
              [FileClock, "Everything audited", "Sign-ins, permission changes, exports and access to sensitive notes are recorded."],
            ].map(([Icon, title, body]) => {
              const I = Icon as typeof Lock;
              return (
                <li key={title as string} className="bg-ivory p-6">
                  <I className="size-5 text-emerald-600" strokeWidth={1.8} />
                  <p className="mt-4 text-[15px] font-semibold">{title as string}</p>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-sand-600">{body as string}</p>
                </li>
              );
            })}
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
