import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbLd, pageMetadata } from "@/lib/seo";
import { CtaBand } from "@/components/marketing/closing";
import { GuideVideo } from "@/components/marketing/guide-video";
import { Container, Display, Eyebrow, Lede } from "@/components/marketing/section";
import { GUIDE } from "@/content/guide";

export const metadata: Metadata = pageMetadata({
  path: "/guide",
  title: "User guide",
  description:
    "How to use KOIN, step by step: short videos and written instructions for every role, from owners and pastors to follow-up teams, Sunday school, house fellowships, care and prayer.",
});

export default function GuidePage() {
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: "User guide", path: "/guide" }])} />
      <Container className="pt-14 pb-10 sm:pt-20">
        <Eyebrow>Guide</Eyebrow>
        <Display as="h1" className="mt-5 max-w-3xl">
          How to use KOIN, <em className="text-emerald-700">step by step.</em>
        </Display>
        <Lede className="mt-5 max-w-2xl">
          Find your role below. Each guide has a short video of the real app and every step written out, using the same words you&apos;ll see on screen.
        </Lede>
      </Container>

      <Container className="grid gap-10 pb-24 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav aria-label="Guide contents" className="lg:sticky lg:top-24 lg:self-start">
          {GUIDE.map((g) => (
            <div key={g.id} className="mb-6">
              <p className="mb-2 text-[12px] font-semibold tracking-[0.12em] text-sand-500 uppercase">{g.title}</p>
              <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
                {g.sections.map((s) => (
                  <li key={s.id}>
                    <a href={`#${s.id}`} className="block rounded-md border border-sand-200 px-3 py-1.5 text-[14px] text-sand-700 hover:border-emerald-300 hover:text-emerald-700 lg:border-0 lg:px-2 lg:py-1">
                      {s.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="flex min-w-0 flex-col gap-16">
          {GUIDE.map((g) => (
            <section key={g.id} aria-labelledby={`g-${g.id}`}>
              <h2 id={`g-${g.id}`} className="mb-8 font-serif text-[34px] leading-tight sm:text-[40px]">
                {g.title}
              </h2>
              <div className="flex flex-col gap-14">
                {g.sections.map((s) => (
                  <article key={s.id} id={s.id} className="scroll-mt-24" aria-labelledby={`h-${s.id}`}>
                    <p className="text-[12px] font-semibold tracking-[0.12em] text-emerald-700 uppercase">For: {s.who}</p>
                    <h3 id={`h-${s.id}`} className="mt-2 text-[24px] font-semibold tracking-tight">
                      {s.title}
                    </h3>
                    <p className="mt-2 max-w-2xl text-[16px] leading-relaxed text-sand-600">{s.intro}</p>
                    {s.video && <GuideVideo slug={s.video} title={s.title} className="mt-6" />}
                    <ol className="mt-6 flex flex-col gap-4">
                      {s.steps.map((step, i) => (
                        <li key={step.title} className="flex gap-4">
                          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-600 text-[14px] font-semibold text-white">{i + 1}</span>
                          <div className="min-w-0 pt-1">
                            <p className="font-semibold">{step.title}</p>
                            {step.detail && <p className="mt-1 text-[15px] leading-relaxed text-sand-700">{step.detail}</p>}
                            {step.list && (
                              <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-[15px] leading-relaxed text-sand-700">
                                {step.list.map((l) => (
                                  <li key={l}>{l}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        </li>
                      ))}
                    </ol>
                    {s.tips && (
                      <div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
                        <p className="text-[13px] font-semibold text-emerald-800 dark:text-emerald-200">Good to know</p>
                        <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-5 text-[14px] text-sand-700">
                          {s.tips.map((t) => (
                            <li key={t}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      </Container>
      <CtaBand title="Still have a question?" body="Send us a message and we'll help you set things up for your church." secondary={{ href: "/contact", label: "Contact us" }} />
    </>
  );
}
