import { Check } from "lucide-react";
import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbLd, pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { CtaBand, Faq, type FaqItem } from "@/components/marketing/closing";
import { Container, Display, Eyebrow, Lede } from "@/components/marketing/section";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/money";
import { LIMIT_LABELS, PLANS } from "@/lib/plans";
import { cn } from "@/lib/utils";

export const metadata: Metadata = pageMetadata({
  path: "/pricing",
  title: "Pricing",
  description:
    "KOIN pricing in naira: a free plan for church plants, and simple monthly or yearly plans for growing and large churches. Pay by card, bank transfer or USSD.",
});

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

const linkCls = "font-medium text-emerald-700 hover:underline";

const FAQ: FaqItem[] = [
  {
    q: "Is the Free plan really free?",
    a: "Yes. Churches of up to 150 people can use KOIN for as long as they like, with every feature included. You don't need a card to sign up, and you only pay if you choose a bigger plan.",
  },
  {
    q: "How do we pay?",
    a: "In naira, through Paystack, by card, bank transfer or USSD. Prices include VAT. An owner or administrator pays from Administration → Billing inside KOIN.",
  },
  {
    q: "Monthly or yearly: which is better?",
    a: "Yearly costs the same as ten months, so you get two months free, and your treasurer makes one payment a year instead of twelve. Monthly is there if you'd rather start small.",
  },
  {
    q: "Does our plan renew automatically?",
    a: "If you pay by card, yes, until you turn renewal off in Billing. If you pay by transfer or USSD, nothing is charged automatically: we email you before your plan ends so you can renew.",
  },
  {
    q: "What happens if we don't renew?",
    a: "Your church keeps its plan for 7 more days, then moves to the Free plan. Nothing is deleted. You just can't add more than the Free plan allows until you choose a plan again.",
  },
  {
    q: "What if our church grows past our plan?",
    a: "Everything you already have keeps working. KOIN will let you know when you reach a limit, such as the number of people, and you can upgrade in a minute. When you change plan, any unused days you've paid for are added to the new plan, so you never pay twice for the same time.",
  },
  {
    q: "Can we get a refund?",
    a: (
      <>
        Yes. If you pay for the first time and decide within 14 days that KOIN isn&apos;t right for your church, we refund you in full. The details are in our{" "}
        <Link href="/refunds" className={linkCls}>Refund policy</Link>.
      </>
    ),
  },
  {
    q: "Do WhatsApp messages cost extra?",
    a: "Not from KOIN. “Open in WhatsApp” is free for everyone. If your church connects its own WhatsApp Business number for automatic sending, Meta bills your church directly for those conversations.",
  },
  {
    q: "We have several branches. Is there one price for all of them?",
    a: (
      <>
        Yes. Networks, parishes and denominations can have one arranged price covering every branch, each with its own private workspace.{" "}
        <Link href="/contact" className={linkCls}>Talk to us</Link> about it.
      </>
    ),
  },
  {
    q: "Do we need to install anything?",
    a: "No. KOIN works in the browser on any phone, tablet or computer, so your volunteers can use the phones they already have.",
  },
];

const fmt = (minor: number) => (minor === 0 ? "₦0" : formatMoney(minor, "NGN"));
const lim = (n: number | null) => (n === null ? "Unlimited" : n === 0 ? "—" : n.toLocaleString());

export default function PricingPage() {
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: "Pricing", path: "/pricing" }])} />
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
            const price = fmt(p.priceMonthlyMinor);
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
                <p className="mt-6 font-serif text-[44px] leading-none">
                  {price}
                  {p.priceMonthlyMinor !== 0 && <span className={cn("ml-1 font-sans text-sm", featured ? "text-ivory/60" : "text-sand-500")}>/ month</span>}
                </p>
                <p className={cn("mt-2 text-[13px]", featured ? "text-ivory/60" : "text-sand-500")}>
                  {p.priceYearlyMinor ? `or ${formatMoney(p.priceYearlyMinor, "NGN")} a year — two months free` : "Free for as long as you like"}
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
                    <Link href="/signup">{p.code === "free" ? "Start free" : "Start with KOIN"}</Link>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="mt-6 text-[13px] text-sand-500">
          Prices include VAT. Every church starts on Free and can upgrade at any time — pay securely with Paystack by card, bank transfer or USSD. WhatsApp
          messages sent through your own WhatsApp Business number are billed by Meta directly to your church; &ldquo;Open in WhatsApp&rdquo; is free.
          Networks and denominations with several branches: talk to us about one price for all your churches.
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
      <Faq items={FAQ} title={<>Plain answers about <em className="text-emerald-700">paying for KOIN.</em></>} />
      <CtaBand
        title={<>Start free today. <em className="text-emerald-200">Upgrade when you grow.</em></>}
        body="Set up your church in minutes. No card needed for the Free plan."
        secondary={{ href: "/contact", label: "Talk to us" }}
      />
    </>
  );
}
