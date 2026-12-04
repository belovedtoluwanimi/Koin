import type { Metadata } from "next";
import Link from "next/link";
import { KoinMark } from "@/components/brand/logo";
import { Photo } from "@/components/marketing/photo";
import { Container, Display, Eyebrow, Lede } from "@/components/marketing/section";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "About KOIN", description: "KOIN is an independent company helping churches make sure no one walks alone." };

export default function AboutPage() {
  return (
    <>
      <Container className="pt-16 pb-20 sm:pt-24">
        <Eyebrow>About</Eyebrow>
        <Display as="h1" className="mt-6 max-w-4xl">
          We exist so <em className="text-emerald-700">no one walks alone.</em>
        </Display>
        <Lede className="mt-6">
          KOIN is an independent company building church connection software for Africa and beyond: tools that are premium in craft, human in spirit, and trustworthy
          with what matters most.
        </Lede>
      </Container>
      <Container className="pb-20">
        <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
          <Photo
            name="church-greeting"
            alt="A pastor greeting a member of the congregation in a church"
            className="h-72 sm:h-[440px]"
            sizes="(min-width: 640px) 58vw, 100vw"
            caption={<>Ministry happens one person at a time.</>}
          />
          <Photo name="generations" alt="An elderly man and a young man sitting together, smiling" className="h-72 sm:h-[440px]" position="center 35%" sizes="(min-width: 640px) 40vw, 100vw" />
        </div>
        <p className="mt-3 text-right text-[12px] text-sand-400">Photography: Pexels. Illustrative only.</p>
      </Container>
      <section className="theme-light bg-ink text-ivory">
        <Container className="grid gap-14 py-24 lg:grid-cols-2 lg:gap-20">
          <div>
            <KoinMark className="size-12 text-emerald-300" />
            <h2 className="mt-8 font-serif text-[44px] leading-[1.05]">
              Why the name <em className="text-emerald-200">KOIN?</em>
            </h2>
          </div>
          <div className="flex flex-col gap-5 text-[17px] leading-relaxed text-ivory/70">
            <p>
              <em className="font-serif text-2xl text-ivory">Koinonia</em> is the word the early church used for fellowship — a shared life, held in common.
            </p>
            <p>
              The KOIN mark is a K whose arms open into an embrace around a single person: a community that always makes room for one more.
            </p>
            <p>
              We started KOIN because churches don&apos;t lack people or love. They lack a calm, connected way to make sure no one slips through the cracks — from a
              first visit to a life of service.
            </p>
          </div>
        </Container>
      </section>
      <Container className="grid gap-10 py-24 md:grid-cols-3">
        {[
          ["People, not numbers", "Every screen starts from a person and a next step — never a vanity metric or a spiritual “score”."],
          ["Simple for a volunteer", "Powerful enough for a pastor, structured enough for an administrator, and comfortable on a phone."],
          ["Trust as a feature", "Sensitive pastoral information is protected by design, from the database up."],
        ].map(([t, b]) => (
          <div key={t} className="border-t border-sand-300 pt-6">
            <p className="font-serif text-[28px] leading-tight">{t}</p>
            <p className="mt-3 text-[15px] text-sand-600">{b}</p>
          </div>
        ))}
      </Container>
      <Container className="pb-24">
        <p className="mb-6 text-[14px] text-sand-500">The KOIN platform was designed and built by Grove Connect.</p>
        <div className="flex flex-col items-start gap-6 rounded-xl border border-sand-200 bg-surface p-8 sm:flex-row sm:items-center sm:justify-between sm:p-10">
          <p className="font-serif text-[32px] leading-tight">Help your church care intentionally.</p>
          <Button asChild size="lg" variant="dark">
            <Link href="/signup">Start with KOIN</Link>
          </Button>
        </div>
      </Container>
    </>
  );
}
