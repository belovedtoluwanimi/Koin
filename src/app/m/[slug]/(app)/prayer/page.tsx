import type { Metadata } from "next";
import { PageTitle, Section, Tile } from "@/components/member/bits";
import { PrayerForm } from "@/components/member/forms";
import { dateLocale } from "@/i18n/config";
import { getT } from "@/i18n/server";
import type { MessageKey } from "@/i18n/messages/en";
import { formatDate } from "@/lib/utils";
import { memberPrayers } from "@/server/member/data";
import { memberChurch } from "@/server/member/auth";
import { requireMember } from "@/server/member/page";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const c = await memberChurch((await params).slug);
  return { title: (await getT(c?.language))("member.nav.prayer") };
}

const STATUS: Record<string, MessageKey> = {
  new: "member.prayer.status.new",
  assigned: "member.prayer.status.praying",
  praying: "member.prayer.status.praying",
  follow_up: "member.prayer.status.follow_up",
  answered: "member.prayer.status.answered",
  closed: "member.prayer.status.closed",
};

export default async function MemberPrayerPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const m = await requireMember(slug);
  const [list, t] = await Promise.all([memberPrayers(m), getT(m.church.language)]);
  return (
    <>
      <PageTitle sub={t("member.prayer.sub", { name: m.church.name })}>{t("member.nav.prayer")}</PageTitle>
      <PrayerForm slug={slug} />
      <Section title={t("member.prayer.mine")}>
        {list.length ? (
          <ul className="flex flex-col gap-3">
            {list.map((p) => (
              <li key={p.id}>
                <Tile>
                  <p className="text-[12px] text-sand-500">
                    {formatDate(p.createdAt, { locale: dateLocale(t.locale) })} · {STATUS[p.status] ? t(STATUS[p.status]!) : p.status} · {p.visibility === "private" ? t("prayer.pastorsOnly") : t("member.prayer.team")}
                  </p>
                  <p className="mt-1 whitespace-pre-line text-[15px]">{p.body}</p>
                  {p.prayedCount > 0 && <p className="mt-1 text-[13px] text-emerald-700">{t.n("member.prayer.prayed", p.prayedCount)}</p>}
                </Tile>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-sand-500">{t("member.prayer.none")}</p>
        )}
      </Section>
    </>
  );
}
