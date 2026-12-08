import { CalendarDays, Flame, Megaphone, UsersRound } from "lucide-react";
import Link from "next/link";
import { Section, Tile } from "@/components/member/bits";
import { dateLocale } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { rich } from "@/i18n/rich";
import { formatDate, formatDateTime } from "@/lib/utils";
import { memberHome } from "@/server/member/data";
import { requireMember } from "@/server/member/page";

export default async function MemberHome({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const m = await requireMember(slug);
  const [h, t] = await Promise.all([memberHome(m), getT(m.church.language)]);
  const dl = dateLocale(t.locale);
  const base = `/m/${slug}`;
  return (
    <>
      <h1 className="font-serif text-[40px] leading-[1.05]">
        {rich(t("member.home.hello"), { em: (c) => <em className="text-emerald-700">{c}</em>, name: m.name })}
      </h1>

      <div className="mt-6 grid grid-cols-2 gap-3">
        {[
          { href: `${base}/events`, icon: CalendarDays, label: t("member.nav.events") },
          { href: `${base}/prayer`, icon: Flame, label: h.openPrayers ? t("member.home.prayerCount", { count: h.openPrayers }) : t("member.nav.prayer") },
          { href: `${base}/news`, icon: Megaphone, label: t("member.nav.news") },
          { href: `${base}/me`, icon: UsersRound, label: t("member.home.meHousehold") },
        ].map((l) => (
          <Link key={l.href} href={l.href} className="flex items-center gap-3 rounded-xl border border-sand-200 bg-surface p-4 text-[15px] font-medium shadow-card hover:border-sand-300">
            <l.icon className="size-5 text-emerald-600" /> {l.label}
          </Link>
        ))}
      </div>

      <Section title={t("member.home.latestNews")} more={{ href: `${base}/news`, label: t("member.home.allNews") }}>
        {h.news.length ? (
          <ul className="flex flex-col gap-3">
            {h.news.map((a) => (
              <li key={a.id}>
                <Link href={`${base}/news/${a.id}`} className="block rounded-xl border border-sand-200 bg-surface p-4 shadow-card hover:border-sand-300">
                  <p className="text-[12px] text-sand-500">{formatDate(a.createdAt, { locale: dl })}</p>
                  <p className="mt-0.5 font-semibold">{a.title}</p>
                  <p className="mt-1 line-clamp-2 text-[14px] text-sand-600">{a.body.replace(/[*_]/g, "")}</p>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-sand-500">{t("member.noNews")}</p>
        )}
      </Section>

      <Section title={t("member.home.comingUp")} more={{ href: `${base}/events`, label: t("common.allEvents") }}>
        {h.upcoming.length ? (
          <ul className="flex flex-col gap-3">
            {h.upcoming.map((e) => (
              <li key={e.id}>
                <Tile>
                  <p className="font-semibold">{e.title}</p>
                  <p className="text-[14px] text-sand-600">
                    {formatDateTime(e.startsAt, m.church.timezone, dl)}
                    {e.location ? ` · ${e.location}` : ""}
                  </p>
                  {e.registered && <p className="mt-1 text-[13px] font-medium text-emerald-700">{t("member.youreRegistered")}</p>}
                </Tile>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-sand-500">{t("member.nothingOnCalendar")}</p>
        )}
      </Section>

      <Section title={t("member.home.myGroups")}>
        {h.groups.length ? (
          <ul className="flex flex-col gap-3">
            {h.groups.map((g) => (
              <li key={g.id}>
                <Tile>
                  <p className="font-semibold">{g.name}</p>
                  <p className="text-[14px] text-sand-600">
                    {[
                      g.meetingDay && (g.meetingTime ? t("member.home.dayAt", { day: g.meetingDay, time: g.meetingTime }) : g.meetingDay),
                      g.location,
                      g.leaderName && t("member.home.ledBy", { name: g.leaderName }),
                    ]
                      .filter(Boolean)
                      .join(" · ") || t("member.home.askLeader")}
                  </p>
                </Tile>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-sand-500">{t("member.home.noGroup")}</p>
        )}
      </Section>
    </>
  );
}
