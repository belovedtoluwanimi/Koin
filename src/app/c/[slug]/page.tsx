import { ArrowRight, CalendarDays, Flame, HandHeart } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";
import { getT } from "@/i18n/server";
import { rich } from "@/i18n/rich";
import { systemCtx } from "@/server/authz/context";
import { listPublicEvents } from "@/server/services/events";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const org = await findPublicOrganization((await params).slug);
  const t = await getT(org?.language);
  return { title: org ? t("public.home.metaTitle", { name: org.name }) : t("common.notFound"), robots: { index: false } };
}

export default async function ChurchLanding({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const org = await findPublicOrganization(slug);
  if (!org) notFound();
  const [upcoming, t] = await Promise.all([listPublicEvents(systemCtx(org.id)), getT(org.language)]);
  const links = [
    { href: `/c/${slug}/connect`, icon: HandHeart, title: t("public.home.newTitle"), body: t("public.home.newBody") },
    { href: `/c/${slug}/prayer`, icon: Flame, title: t("public.sharePrayer"), body: t("public.home.prayerBody") },
    ...(upcoming.length
      ? [{ href: `/c/${slug}/events`, icon: CalendarDays, title: t("public.home.eventsTitle"), body: t.n("public.home.eventsBody", upcoming.length) }]
      : []),
  ];
  return (
    <div className="animate-rise">
      <h1 className="font-serif text-[44px] leading-[1.02] sm:text-[52px]">
        {rich(t("common.welcomeTo"), { em: (c) => <em className="text-emerald-700">{c}</em>, name: org.name })}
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
          {t("public.home.memberPrompt", { name: org.name })}{" "}
          <Link href={`/m/${slug}`} className="font-medium text-emerald-700 hover:underline">
            {t("public.home.memberLink")}
          </Link>
        </p>
      )}
    </div>
  );
}
