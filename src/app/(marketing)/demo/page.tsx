import type { Metadata } from "next";
import Link from "next/link";
import { PersonaCard } from "@/components/demo/persona-card";
import { Container, Display, Eyebrow, Lede } from "@/components/marketing/section";
import { PERSONAS } from "@/server/demo/demo";
import { pageMetadata } from "@/lib/seo";

// The first visitor after a deploy may build the demo church (startDemoAction), which takes a little while.
export const maxDuration = 300;

export const metadata: Metadata = pageMetadata({
  path: "/demo",
  title: "Try the demo",
  description: "Look around Grace City Church, a demo church in KOIN, as its pastor, a follow-up volunteer or a home cell leader. No sign-up needed.",
});

export default function DemoPage() {
  return (
    <>
      <Container className="pt-16 pb-12 sm:pt-24">
        <Eyebrow>Demo</Eyebrow>
        <Display as="h1" className="mt-6 max-w-3xl">
          Look around a church <em className="text-emerald-700">running on KOIN.</em>
        </Display>
        <Lede className="mt-6">
          Grace City Church is a made-up church in Lagos with 1,842 people, new visitors, home cells, prayer requests and events. Choose someone on its team to see KOIN the way they do. No sign-up needed.
        </Lede>
      </Container>
      <Container className="pb-12">
        <ul className="grid gap-4 md:grid-cols-3">
          {Object.entries(PERSONAS).map(([key, p]) => (
            <PersonaCard key={key} persona={key} name={p.name} short={p.short} role={p.role} sees={p.sees} />
          ))}
        </ul>
      </Container>
      <Container className="pb-24">
        <div className="max-w-3xl space-y-3 text-[15px] text-sand-600">
          <p>
            <strong className="text-ink">Everything is fictional</strong>, and the demo is read-only, so you can click anything without breaking it. Nothing you change is saved, and no messages are sent. It&apos;s refreshed every night.
          </p>
          <p>Opening the demo signs this browser out of any KOIN account it&apos;s signed in to.</p>
          <p>
            Ready to use it for your own church?{" "}
            <Link href="/signup" className="font-medium text-emerald-700 hover:underline">
              Start with KOIN
            </Link>
            . It&apos;s free for churches of up to 150 people.
          </p>
        </div>
      </Container>
    </>
  );
}
