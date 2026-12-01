import { Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Container, Display, Eyebrow, Lede } from "@/components/marketing/section";
import { Button } from "@/components/ui/button";
import { LIMIT_LABELS, PLANS } from "@/lib/plans";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Pricing", description: "Simple plans for every size of church — from church plants to networks." };

const INCLUDED = [
  "Follow-Up Engine with automations",
  "Care cases & private pastoral notes",
  "Discipleship pathways",
  "Prayer Request Network",
  "Groups & attendance",
  "Roles, custom roles & granular permissions",
  "Public connect & prayer forms with QR codes",
  "Audit log",
];

const fmt = (cents: number | null) => (cents === null ? null : cents === 0 ? "$0" : `$${(cents / 100).toFixed(0)}`);
const lim = (n: number | null) => (n === null ? "Unlimited" : n.toLocaleString());

export default function PricingPage() {
  return (
    <>
      <Container className="pt-16 pb-12 sm:pt-24">
        <Eyebrow>Pricing</Eyebrow>
        <Display as="h1" className="mt-6 max-w-3xl">
          Room to grow, <em className="text-emerald-700">at every size.</em>
        </Display>
        <Lede className="mt-6">Every plan includes the full KOIN platform. Plans differ only in how many people, team members and messages you need.</Lede>
      </Container>
      <Container className="pb-20">
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {PLANS.map((p) => {
            const featured = p.code === "growth";
            const price = fmt(p.priceMonthlyCents);
            return (
              <li
                key={p.code}
                className={cn(
                  "flex flex-col rounded-xl border p-6 sm:p-7",
                  featured ? "border-ink bg-ink text-ivory shadow-[0_30px_60px_-30px_rgb(15_20_18/0.6)]" : "border-sand-200 bg-surface",
                )}
              >
                <div className="flex items-center justify-between">
                  <p className="text-[15px] font-semibold">{p.name}</p>
                  {featured && <span className="rounded-full bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200">Most churches</span>}
                </div>
                <p className={cn("mt-2 min-h-[44px] text-[14px]", featured ? "text-ivory/65" : "text-sand-600")}>{p.description}</p>
                <p className="mt-6 font-serif text-[52px] leading-none">
                  {price ?? "Let's talk"}
                  {price && p.priceMonthlyCents !== 0 && <span className={cn("ml-1 font-sans text-sm", featured ? "text-ivory/60" : "text-sand-500")}>/ month</span>}
                </p>
                <dl className={cn("mt-6 flex flex-col gap-2 border-t pt-5 text-[14px]", featured ? "border-ivory/10" : "border-sand-100")}>
                  {(Object.keys(LIMIT_LABELS) as (keyof typeof LIMIT_LABELS)[]).map((k) => (
                    <div key={k} className="flex justify-between gap-3">
                      <dt className={featured ? "text-ivory/60" : "text-sand-500"}>{LIMIT_LABELS[k]}</dt>
                      <dd className="tabular font-medium">{lim(p.limits[k])}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-auto pt-7">
                  <Button
                    asChild
                    size="lg"
                    variant={featured ? "primary" : "secondary"}
                    className={cn("w-full", featured && "bg-ivory text-ink hover:bg-surface")}
                  >
                    {p.code === "enterprise" ? (
                      <a href="mailto:hello@groveconnect.example?subject=KOIN%20Enterprise">Talk to us</a>
                    ) : (
                      <Link href="/signup">{p.code === "free" ? "Start free" : "Start with KOIN"}</Link>
                    )}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="mt-6 text-[13px] text-sand-500">
          Every church starts on Free. Upgrades to paid plans are arranged directly with Grove Connect while online payments are being introduced — your
          workspace keeps working throughout.
        </p>
      </Container>
      <section className="border-t border-sand-200 bg-sand-100/60">
        <Container className="grid gap-10 py-20 lg:grid-cols-[1fr_1.4fr]">
          <div>
            <Eyebrow>Included in every plan</Eyebrow>
            <h2 className="mt-5 font-serif text-[40px] leading-tight">The whole platform. No feature gates on care.</h2>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {INCLUDED.map((f) => (
              <li key={f} className="flex items-start gap-3 rounded-lg border border-sand-200 bg-ivory p-4 text-[15px]">
                <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" /> {f}
              </li>
            ))}
          </ul>
        </Container>
      </section>
    </>
  );
}
