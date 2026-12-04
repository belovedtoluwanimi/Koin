import { Plus } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Container, Eyebrow } from "@/components/marketing/section";
import { RegisterOrDashboard } from "@/components/marketing/session";
import { Button } from "@/components/ui/button";

export type FaqItem = { q: string; a: ReactNode };

/** Plain questions and answers. Native <details>, so it works without JavaScript and with keyboards and screen readers. */
export function Faq({ items, title = "Questions churches ask", eyebrow = "FAQ", id = "faq" }: { items: FaqItem[]; title?: ReactNode; eyebrow?: string; id?: string }) {
  return (
    <Container id={id} className="grid scroll-mt-24 gap-10 py-20 sm:py-24 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
      <div>
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2 className="mt-5 font-serif text-[36px] leading-[1.05] sm:text-[44px]">{title}</h2>
        <p className="mt-4 max-w-sm text-[15px] text-sand-600">
          Something else on your mind?{" "}
          <Link href="/contact" className="font-medium text-emerald-700 hover:underline">
            Ask us directly
          </Link>
          . We reply within one working day.
        </p>
      </div>
      <div className="divide-y divide-sand-200 border-y border-sand-200">
        {items.map((f) => (
          <details key={f.q} className="group py-1">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4 text-[17px] font-medium marker:hidden [&::-webkit-details-marker]:hidden">
              {f.q}
              <Plus className="size-5 shrink-0 text-emerald-700 transition-transform group-open:rotate-45" aria-hidden />
            </summary>
            <div className="pb-5 text-[15px] leading-relaxed text-sand-700">{f.a}</div>
          </details>
        ))}
      </div>
    </Container>
  );
}

/** The dark closing band used at the foot of the marketing pages. */
export function CtaBand({ title, body, secondary }: { title: ReactNode; body: ReactNode; secondary?: { href: string; label: string } }) {
  return (
    <section className="theme-light relative overflow-hidden bg-ink text-ivory">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(50%_70%_at_50%_100%,rgb(28_111_81/0.45),transparent_70%)]" aria-hidden />
      <Container className="relative flex flex-col items-center py-20 text-center sm:py-28">
        <h2 className="max-w-3xl font-serif text-[40px] leading-[1.02] sm:text-[60px]">{title}</h2>
        <p className="mx-auto mt-5 max-w-lg text-[17px] text-ivory/65">{body}</p>
        <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
          <RegisterOrDashboard size="lg" className="group bg-ivory text-ink hover:bg-surface" />
          {secondary && (
            <Button asChild size="lg" variant="ghost" className="text-ivory hover:bg-ivory/10 hover:text-ivory">
              <Link href={secondary.href}>{secondary.label}</Link>
            </Button>
          )}
        </div>
      </Container>
    </section>
  );
}
