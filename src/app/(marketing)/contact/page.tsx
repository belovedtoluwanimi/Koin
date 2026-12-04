import { Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Container, Display, Eyebrow, Lede } from "@/components/marketing/section";
import { COMPANY } from "@/lib/company";

export const metadata: Metadata = { title: "Contact", description: "Talk to the KOIN team at Grove Connect." };

export default function ContactPage() {
  const digits = COMPANY.phone.replace(/\D/g, "");
  const ways = [
    COMPANY.email && { icon: Mail, label: "Email", value: COMPANY.email, href: `mailto:${COMPANY.email}` },
    COMPANY.phone && { icon: Phone, label: "Phone", value: COMPANY.phone, href: `tel:${COMPANY.phone.replace(/\s/g, "")}` },
    digits && { icon: MessageCircle, label: "WhatsApp", value: "Chat with us", href: `https://wa.me/${digits}` },
    COMPANY.address && { icon: MapPin, label: "Office", value: COMPANY.address, href: null },
  ].filter(Boolean) as { icon: typeof Mail; label: string; value: string; href: string | null }[];

  return (
    <Container className="pt-16 pb-24 sm:pt-24">
      <Eyebrow>Contact</Eyebrow>
      <Display as="h1" className="mt-6 max-w-3xl">
        We&apos;d love to <em className="text-emerald-700">hear from you.</em>
      </Display>
      <Lede className="mt-6">Questions about KOIN, help setting up your church, billing or refunds: we reply within one working day.</Lede>
      <ul className="mt-12 grid max-w-3xl gap-4 sm:grid-cols-2">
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
      <p className="mt-10 max-w-3xl text-[14px] text-sand-600">
        {COMPANY.name}
        {COMPANY.registration && ` · ${COMPANY.registration}`}
        {COMPANY.address && ` · ${COMPANY.address}`}. For billing questions, see our{" "}
        <Link href="/refunds" className="text-emerald-700 hover:underline">Refund policy</Link>.
      </p>
    </Container>
  );
}
