import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle } from "@/components/member/bits";
import { dateLocale } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { formatDate } from "@/lib/utils";
import { memberAnnouncements } from "@/server/member/data";
import { memberChurch } from "@/server/member/auth";
import { requireMember } from "@/server/member/page";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const c = await memberChurch((await params).slug);
  return { title: (await getT(c?.language))("member.nav.news") };
}

export default async function MemberNews({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const m = await requireMember(slug);
  const [list, t] = await Promise.all([memberAnnouncements(m, 50), getT(m.church.language)]);
  return (
    <>
      <PageTitle>{t("member.nav.news")}</PageTitle>
      {list.length ? (
        <ul className="flex flex-col gap-3">
          {list.map((a) => (
            <li key={a.id}>
              <Link href={`/m/${slug}/news/${a.id}`} className="block rounded-xl border border-sand-200 bg-surface p-4 shadow-card hover:border-sand-300">
                <p className="text-[12px] text-sand-500">
                  {a.pinned && t("member.news.pinned")}
                  {formatDate(a.createdAt, { locale: dateLocale(t.locale) })}
                </p>
                <p className="mt-0.5 font-semibold">{a.title}</p>
                <p className="mt-1 line-clamp-2 text-[14px] text-sand-600">{a.body.replace(/[*_]/g, "")}</p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[15px] text-sand-500">{t("member.noNews")}</p>
      )}
    </>
  );
}
