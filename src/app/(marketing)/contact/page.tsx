import { Clock, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/json-ld";
import { breadcrumbLd, pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { CtaBand } from "@/components/marketing/closing";
import { ContactForm } from "@/components/marketing/contact-form";
import { Container, Display, Eyebrow, Lede } from "@/components/marketing/section";
import { COMPANY } from "@/lib/company";

export const metadata: Metadata = pageMetadata({
  path: "/contact",
  title: "Contact",
  description:
    "Talk to the KOIN team about your church, a demo, pricing, billing or anything else.",
});

export default function ContactPage() {
  const digits = COMPANY.phone.replace(/\D/g, "");
  const ways = [
    digits && { icon: MessageCircle, label: "WhatsApp", value: "Chat with us", href: `https://wa.me/${digits}` },
    COMPANY.email && { icon: Mail, label: "Email", value: COMPANY.email, href: `mailto:${COMPANY.email}` },
    COMPANY.phone && { icon: Phone, label: "Phone", value: COMPANY.phone, href: `tel:${COMPANY.phone.replace(/\s/g, "")}` },
    COMPANY.address && { icon: MapPin, label: "Office", value: COMPANY.address, href: null },
    { icon: Clock, label: "Hours", value: "Nigerian business hours, Monday to Friday", href: null },
  ].filter(Boolean) as { icon: typeof Mail; label: string; value: string; href: string | null }[];

  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: "Contact", path: "/contact" }])} />
      <Container className="pt-16 pb-12 sm:pt-24">
        <Eyebrow>Contact</Eyebrow>
        <Display as="h1" className="mt-6 max-w-3xl">
          We&apos;d love to <em className="text-emerald-700">hear from you.</em>
        </Display>
        <Lede className="mt-6">Questions about KOIN, a demo for your church, help setting up, billing or refunds: send us a message and we&apos;ll reply within one working day.</Lede>
      </Container>

      <Container className="grid gap-10 pb-24 lg:grid-cols-[1fr_1.5fr] lg:gap-14">
        <div className="flex flex-col gap-8">
          <ul className="flex flex-col gap-3">
            {ways.map((w) => (
              <li key={w.label} className="flex items-start gap-4 rounded-xl border border-sand-200 bg-surface p-5">
                <w.icon className="mt-0.5 size-5 shrink-0 text-emerald-700" />
                <div>
                  <p className="text-[13px] text-sand-500">{w.label}</p>
                  {w.href ? (
                    <a href={w.href} className="font-medium text-ink hover:text-emerald-700" target={w.href.startsWith("http") ? "_blank" : undefined} rel="noreferrer">
                      {w.value}
                    </a>
                  ) : (
                    <p className="font-medium text-ink">{w.value}</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="rounded-xl border border-sand-200 p-6">
            <h2 className="font-semibold">What happens next</h2>
            <ol className="mt-3 flex list-decimal flex-col gap-2 pl-5 text-[15px] text-sand-700">
              <li>Your message comes straight to the KOIN team.</li>
              <li>We reply by email, or WhatsApp if you leave a number, within one working day.</li>
              <li>If you&apos;d like, we&apos;ll walk your team through KOIN on a call and help you set up your church.</li>
            </ol>
          </div>
          <p className="text-[14px] text-sand-600">
            {COMPANY.name}
            {COMPANY.registration && ` · ${COMPANY.registration}`}
            {COMPANY.address && ` · ${COMPANY.address}`}. For billing questions, see our{" "}
            <Link href="/refunds" className="text-emerald-700 hover:underline">Refund policy</Link> and{" "}
            <Link href="/pricing#faq" className="text-emerald-700 hover:underline">pricing questions</Link>.
          </p>
        </div>

        <div className="rounded-xl border border-sand-200 bg-surface p-6 sm:p-8">
          <h2 className="font-serif text-[30px] leading-tight">Send us a message</h2>
          <p className="mt-1.5 mb-6 text-[14px] text-sand-500">All fields are needed except the ones marked optional.</p>
          <ContactForm />
        </div>
      </Container>

      <CtaBand
        title={<>Ready when <em className="text-emerald-200">your church is.</em></>}
        body="You can also set up your church yourself in a few minutes. The Free plan needs no card."
        secondary={{ href: "/features", label: "See all features" }}
      />
    </>
  );
}
