import { ArrowRight, CalendarDays, Flame, HandCoins, HandHeart } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";
import { systemCtx } from "@/server/authz/context";
import { listPublicEvents } from "@/server/services/events";
import { publicGiving } from "@/server/services/online-giving";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const org = await findPublicOrganization((await params).slug);
  return { title: org ? `Welcome to ${org.name}` : "Not found", robots: { index: false } };
}

export default async function ChurchLanding({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const org = await findPublicOrganization(slug);
  if (!org) notFound();
  const [upcoming, giving] = await Promise.all([listPublicEvents(systemCtx(org.id)), publicGiving(org.id)]);
  const links = [
    { href: `/c/${slug}/connect`, icon: HandHeart, title: "I'm new here", body: "Fill in a connect card so we can welcome you properly." },
    { href: `/c/${slug}/prayer`, icon: Flame, title: "Share a prayer request", body: "Our prayer team would be honoured to pray with you." },
    ...(upcoming.length
      ? [{ href: `/c/${slug}/events`, icon: CalendarDays, title: "Upcoming events", body: `${upcoming.length} coming up — register in under a minute.` }]
      : []),
    ...(giving ? [{ href: `/c/${slug}/give`, icon: HandCoins, title: "Give", body: "Tithes and offerings online, paid securely through Paystack." }] : []),
  ];
  return (
    <div className="animate-rise">
      <h1 className="font-serif text-[44px] leading-[1.02] sm:text-[52px]">
        Welcome to <em className="text-emerald-700">{org.name}.</em>
      </h1>
      {org.description && <p className="mt-4 text-[16px] leading-relaxed text-sand-600">{org.description}</p>}
      <ul className="mt-10 flex flex-col gap-3">
        {links.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href}
              className="group flex items-center gap-4 rounded-xl border border-sand-200 bg-surface p-5 shadow-card transition-all hover:border-sand-300 hover:shadow-pop"
            >
              <span className="grid size-12 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                <l.icon className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] font-semibold">{l.title}</span>
                <span className="block text-[14px] text-sand-600">{l.body}</span>
              </span>
              <ArrowRight className="size-5 text-sand-400 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
      {org.memberApp && !org.isDemo && (
        <p className="mt-8 text-center text-[15px] text-sand-600">
          Already part of {org.name}?{" "}
          <Link href={`/m/${slug}`} className="font-medium text-emerald-700 hover:underline">
            Sign in to the member app
          </Link>
        </p>
      )}
    </div>
  );
}
