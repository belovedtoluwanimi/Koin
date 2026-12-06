import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbLd, pageMetadata } from "@/lib/seo";
import { KoinMark } from "@/components/brand/logo";
import { CtaBand } from "@/components/marketing/closing";
import { Photo } from "@/components/marketing/photo";
import { Container, Display, Eyebrow, Lede } from "@/components/marketing/section";

export const metadata: Metadata = pageMetadata({
  path: "/about",
  title: "About",
  description:
    "KOIN is an independent company building a church management and relationship platform, so every person in a church is known and no one walks alone.",
});

export default function AboutPage() {
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: "About", path: "/about" }])} />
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
      <section className="border-y border-sand-200 bg-sand-100/60">
        <Container className="grid gap-12 py-24 lg:grid-cols-2 lg:gap-20">
          <div>
            <Eyebrow>Our mission</Eyebrow>
            <p className="mt-6 font-serif text-[34px] leading-[1.1] sm:text-[42px]">
              To help every church know, welcome, follow up, disciple and care for <em className="text-emerald-700">every person</em> God sends to it.
            </p>
          </div>
          <div>
            <Eyebrow>Our vision</Eyebrow>
            <p className="mt-6 font-serif text-[34px] leading-[1.1] sm:text-[42px]">
              Churches across Africa and beyond where <em className="text-emerald-700">no one walks alone</em> — from a first visit to a life of service.
            </p>
          </div>
        </Container>
      </section>
      <Container className="py-24">
        <Eyebrow>Who KOIN serves</Eyebrow>
        <h2 className="mt-5 max-w-3xl font-serif text-[40px] leading-[1.05] sm:text-[52px]">Built for everyone who carries the church&apos;s care.</h2>
        <ul className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              ["Pastors", "See who needs you next, and the care, prayer and growth of the whole church at a glance.", "prayer", "A woman praying", "center"],
              ["Follow-up teams", "Know exactly whom to call this week, and what was said last time.", "welcome", "Two women smiling as they greet each other", "center"],
              ["Group leaders", "Take attendance, see your members and notice when someone drifts.", "bible-study", "People doing a Bible study together", "center"],
              ["Administrators", "One calm, secure place for people, groups, events and giving records.", "women-gathering", "Women in vibrant African attire gathered together", "center 30%"],
            ] as const
          ).map(([t, b, photo, alt, pos]) => (
            <li key={t}>
              <Photo name={photo} alt={alt} className="h-56" position={pos} sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw" />
              <p className="mt-5 font-serif text-[26px] leading-tight">{t}</p>
              <p className="mt-2 text-[15px] text-sand-600">{b}</p>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[12px] text-sand-400">Photography: Pexels. Illustrative only.</p>
        <p className="mt-10 text-[14px] text-sand-500">The KOIN platform was designed and built by Grove Connect.</p>
      </Container>
      <CtaBand
        title={<>Help your church <em className="text-emerald-200">care intentionally.</em></>}
        body="Set up your church in minutes. Free for church plants getting started."
        secondary={{ href: "/contact", label: "Talk to us" }}
      />
    </>
  );
}
