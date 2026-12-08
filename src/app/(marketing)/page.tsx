import { ArrowRight, Database, Download, EyeOff, FileClock, Play, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/json-ld";
import { organizationLd, pageMetadata, softwareLd, websiteLd } from "@/lib/seo";
import Link from "next/link";
import type { CSSProperties } from "react";
import { KoinMark } from "@/components/brand/logo";
import { Gathering } from "@/components/marketing/art";
import { StoryFilmBlock } from "@/components/marketing/film/film-block";
import { DURATION, FILM_POSTER, FILM_SRC, formatTime } from "@/components/marketing/film/timeline";
import { ActivityTicker, HeroStage, LiveActivity, RotatingWord, sheen } from "@/components/marketing/hero";
import { Reveal } from "@/components/marketing/motion";
import { RegisterOrDashboard } from "@/components/marketing/session";
import m from "@/components/marketing/motion.module.css";
import { Container, Display, Eyebrow, Lede } from "@/components/marketing/section";
import { DriftArt } from "@/components/marketing/story/drift-art";
import { Journey } from "@/components/marketing/story/journey";
import { OneBodyArt } from "@/components/marketing/story/one-body";
import s from "@/components/marketing/story/story.module.css";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const DESCRIPTION =
  "KOIN is a church management and relationship platform that helps your church make sure every person is known, welcomed, followed up, discipled and cared for.";
const TITLE = "KOIN — Church Management & Relationship Platform";

export const metadata: Metadata = pageMetadata({
  path: "/",
  title: TITLE,
  absoluteTitle: true,
  // Link previews keep the brand promise.
  shareTitle: "KOIN — Every person known. No one missed.",
  description: DESCRIPTION,
  images: [{ url: FILM_POSTER, width: 1920, height: 1080, alt: "The KOIN mark: a K whose arm embraces one person" }],
  videos: [{ url: FILM_SRC, width: 1920, height: 1080, type: "video/mp4" }],
});

function Words({ text, start = 0 }: { text: string; start?: number }) {
  return (
    <>
      {text.split(" ").map((w, i) => (
        <span key={i}>
          <span className={m.word} style={{ "--i": start + i } as CSSProperties}>
            {w}
          </span>{" "}
        </span>
      ))}
    </>
  );
}

const CRACKS = [
  {
    lead: "She visited once.",
    turn: "No one called.",
    body: "Her connect card sat in a tray until Thursday. By then she had tried another church.",
  },
  {
    lead: "He stopped coming.",
    turn: "No one noticed.",
    body: "Three years on the welcome team. It has been six Sundays, and nobody has asked why.",
  },
  {
    lead: "She’s grieving.",
    turn: "Alone.",
    body: "The meals stopped a week after the funeral. The grief didn’t.",
  },
];

export default function HomePage() {
  return (
    <>
      <JsonLd data={[organizationLd(), websiteLd(), softwareLd()]} />
      {/* ── 1 · Hero + the film ─────────────────────────── */}
      <HeroStage>
        <LiveActivity />
        <Container className="relative pt-12 text-center sm:pt-20">
          <p className={cn(m.fadeUp, "inline-flex items-center gap-2 rounded-full border border-emerald-200/70 bg-surface/70 px-3.5 py-1.5 text-[10px] font-semibold tracking-[0.1em] whitespace-nowrap sm:tracking-[0.16em] text-emerald-700 uppercase backdrop-blur sm:text-[12px]")}>
            <KoinMark className="size-3.5" /> Church connection, made intentional
          </p>
          <h1 className="mx-auto mt-6 max-w-4xl font-serif text-[48px] leading-[0.98] tracking-[-0.02em] sm:text-[80px] lg:text-[96px]">
            <Words text="Every person known." />
            <br />
            <em className="text-emerald-700">
              <Words text="No one missed." start={3} />
            </em>
          </h1>
          <div className={m.fadeUp} style={{ "--delay": "650ms" } as CSSProperties}>
            <Lede className="mx-auto mt-7 max-w-2xl text-[17px] sm:text-[20px]">
              KOIN helps your church make sure every person is{" "}
              <RotatingWord className="font-serif text-[1.15em] text-emerald-700 italic" />
              <br className="hidden sm:block" /> so your fellowship grows together as one body.
            </Lede>
            <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
              <Button asChild size="lg" variant="dark" className={cn(sheen, "group")}>
                <a href="#story-film">
                  <Play className="fill-current transition-transform group-hover:scale-110" /> Watch the story <span className="opacity-60">· {formatTime(DURATION)}</span>
                </a>
              </Button>
              <RegisterOrDashboard size="lg" variant="secondary" className="group" />
            </div>
          </div>
          <ActivityTicker className={cn(m.fadeUp, "-mx-5 mt-10 sm:-mx-8")} />
        </Container>
        <Container className="relative pt-12 pb-20 sm:pt-16 sm:pb-28">
          <div className={cn(m.fadeUp, "mx-auto max-w-[1080px]")} style={{ "--delay": "900ms" } as CSSProperties}>
            <StoryFilmBlock />
            <p className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[13px] text-sand-500">
              <span>Captions tell the story — sound is optional.</span>
              <span className="flex flex-wrap gap-x-5 gap-y-2">
                <a href="/media/koin-launch.mp4" target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 font-medium text-emerald-700 hover:underline">
                  <Play className="size-3.5" /> Launch film · 0:45
                </a>
                <a href={FILM_SRC} download className="inline-flex items-center gap-1.5 font-medium text-emerald-700 hover:underline">
                  <Download className="size-3.5" /> Download the film (MP4)
                </a>
              </span>
            </p>
          </div>
        </Container>
      </HeroStage>

      {/* ── 2 · The cracks ──────────────────────────────── */}
      <section className="border-t border-sand-200 bg-sand-100/50">
        <Container className="py-20 sm:py-28">
          <Reveal className="max-w-3xl">
            <Eyebrow>Why KOIN exists</Eyebrow>
            <Display className="mt-6">
              People rarely leave a church loudly. <em className="text-emerald-700">They drift.</em>
            </Display>
            <Lede className="mt-6">Not because no one cares — because no one knew. Paper cards, spreadsheets and good intentions can’t hold a whole congregation.</Lede>
          </Reveal>
          <ul className="mt-14 grid gap-4 md:grid-cols-3">
            {CRACKS.map((c, i) => (
              <Reveal as="li" key={c.lead} delay={i * 140} className="flex flex-col rounded-2xl border border-sand-200 bg-surface p-6 shadow-card sm:p-7">
                <DriftArt variant={i as 0 | 1 | 2} className="-mx-2 mb-4" />
                <p className="font-serif text-[30px] leading-[1.05]">
                  {c.lead} <em className="text-sand-500">{c.turn}</em>
                </p>
                <p className="mt-3 text-[15px] leading-relaxed text-sand-600">{c.body}</p>
              </Reveal>
            ))}
          </ul>
          <Reveal className="mx-auto mt-16 max-w-3xl text-center">
            <p className="font-serif text-[26px] leading-[1.2] text-ink sm:text-[34px]">
              &ldquo;Which of you, having a hundred sheep and losing one of them, does not leave the ninety-nine and go after the one?&rdquo;
            </p>
            <p className="mt-4 text-[13px] font-semibold tracking-[0.16em] text-sand-500 uppercase">Luke 15:4</p>
          </Reveal>
        </Container>
      </section>

      {/* ── 3 · The vision: one body (scroll-assembled) ── */}
      <section data-scrolly className="relative h-[230vh] motion-reduce:h-auto" style={{ "--p": 0 } as CSSProperties}>
        <div className="sticky top-0 flex min-h-dvh items-center overflow-hidden py-16 motion-reduce:static">
          <Container className="grid items-center gap-6 lg:grid-cols-[1fr_1.1fr] lg:gap-12">
            <div>
              <Eyebrow>The vision</Eyebrow>
              <h2 className="mt-6 font-serif text-[44px] leading-[1] tracking-[-0.01em] sm:text-[64px] lg:text-[76px]">
                <span className={cn(s.litLine, "block")} style={{ "--at": 0.02 } as CSSProperties}>
                  Many members.
                </span>
                <span className={cn(s.litLine, "block")} style={{ "--at": 0.3 } as CSSProperties}>
                  One body.
                </span>
                <em className={cn(s.litLine, "block text-emerald-700")} style={{ "--at": 0.72 } as CSSProperties}>
                  No one left out.
                </em>
              </h2>
              <p className="mt-6 max-w-md text-[16px] leading-relaxed text-sand-600 sm:text-[18px]">
                The early church called it <em className="font-serif text-[1.15em] text-ink">koinonia</em> — fellowship, a shared life. &ldquo;If one member
                suffers, all suffer together.&rdquo; KOIN exists to help your church live that out, one person at a time.
              </p>
              <p className="mt-4 text-[12px] font-semibold tracking-[0.16em] text-sand-500 uppercase">Acts 2:42 · 1 Corinthians 12:26</p>
            </div>
            <div className="relative mx-auto w-full max-w-[300px] sm:max-w-[460px] lg:max-w-none">
              <OneBodyArt className="w-full" />
            </div>
          </Container>
        </div>
      </section>

      {/* ── 4 · How: Ada's journey ──────────────────────── */}
      <section id="how" className="scroll-mt-16 border-t border-sand-200">
        <Container className="py-20 sm:py-28">
          <Reveal className="mb-14 max-w-3xl sm:mb-20">
            <Eyebrow>How KOIN helps</Eyebrow>
            <Display className="mt-6">
              Follow one person <em className="text-emerald-700">through your church.</em>
            </Display>
            <Lede className="mt-6">
              Meet Ada. Here is how a church using KOIN makes sure she is known, welcomed, followed up, discipled and cared for — until she becomes part of the welcome.
            </Lede>
          </Reveal>
          <Journey />
        </Container>
      </section>

      {/* ── 5 · Trust ───────────────────────────────────── */}
      <section className="border-t border-sand-200 bg-sand-100/50">
        <Container className="py-14 sm:py-16">
          <Reveal className="grid items-center gap-8 lg:grid-cols-[1fr_2fr]">
            <div>
              <p className="flex items-center gap-2 text-[13px] font-semibold tracking-[0.14em] text-emerald-700 uppercase">
                <ShieldCheck className="size-4" /> Privacy & permissions
              </p>
              <p className="mt-3 font-serif text-[30px] leading-[1.05] sm:text-[36px]">Pastoral care is sacred.</p>
              <Link href="/security" className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-medium text-emerald-700 hover:underline">
                How KOIN protects your church <ArrowRight className="size-3.5" />
              </Link>
            </div>
            <ul className="grid gap-4 sm:grid-cols-3">
              {[
                [Database, "Every church isolated", "One church’s records can never be read from another church’s workspace."],
                [EyeOff, "Private notes stay private", "Care notes are visible only to the people your church allows."],
                [FileClock, "Everything audited", "Sign-ins, permission changes, exports and access to sensitive notes are recorded."],
              ].map(([Icon, title, body]) => {
                const I = Icon as typeof Database;
                return (
                  <li key={title as string} className="rounded-xl border border-sand-200 bg-surface p-5">
                    <I className="size-5 text-emerald-600" strokeWidth={1.8} />
                    <p className="mt-3 text-[15px] font-semibold">{title as string}</p>
                    <p className="mt-1 text-[13.5px] leading-relaxed text-sand-600">{body as string}</p>
                  </li>
                );
              })}
            </ul>
          </Reveal>
        </Container>
      </section>

      {/* ── 6 · CTA ─────────────────────────────────────── */}
      <section className="theme-light relative overflow-hidden bg-ink text-ivory">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(50%_70%_at_50%_100%,rgb(28_111_81/0.45),transparent_70%)]" aria-hidden />
        <Container className="relative flex flex-col items-center py-24 text-center sm:py-32">
          <Reveal variant="scale" className="w-[240px] sm:w-[320px]">
            <Gathering tone="dark" className="w-full" />
          </Reveal>
          <Reveal>
            <h2 className="mt-4 max-w-3xl font-serif text-[44px] leading-[1] sm:text-[76px]">
              Build a fellowship where <em className="text-emerald-200">no one is missed.</em>
            </h2>
            <p className="mx-auto mt-6 max-w-lg text-[17px] text-ivory/65">Set up your church in minutes. Free for church plants getting started.</p>
            <div className="mt-10 flex flex-col justify-center gap-3 sm:flex-row">
              <RegisterOrDashboard size="lg" className="group bg-ivory text-ink hover:bg-surface" />
              <Button asChild size="lg" variant="ghost" className="text-ivory hover:bg-ivory/10 hover:text-ivory">
                <Link href="/demo">Try the demo</Link>
              </Button>
              <Button asChild size="lg" variant="ghost" className="text-ivory hover:bg-ivory/10 hover:text-ivory">
                <Link href="/features">See all features</Link>
              </Button>
            </div>
            <p className="mt-14 flex items-center justify-center gap-2 text-[13px] text-ivory/45">
              <KoinMark className="size-4 text-emerald-300" /> “So we, though many, are one body in Christ.” — Romans 12:5
            </p>
          </Reveal>
        </Container>
      </section>
    </>
  );
}
