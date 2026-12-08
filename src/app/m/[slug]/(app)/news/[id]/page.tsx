import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RichText } from "@/components/announcements/rich-text";
import { dateLocale } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { formatDate } from "@/lib/utils";
import { memberAnnouncement } from "@/server/member/data";
import { requireMember } from "@/server/member/page";

export default async function MemberNewsItem({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const m = await requireMember(slug);
  const a = await memberAnnouncement(m, id);
  if (!a) notFound();
  const t = await getT(m.church.language);
  return (
    <article>
      <Link href={`/m/${slug}/news`} className="text-[14px] font-medium text-emerald-700 hover:underline">
        {t("member.news.back")}
      </Link>
      <p className="mt-4 text-[12px] font-semibold tracking-[0.14em] text-emerald-700 uppercase">{formatDate(a.createdAt, { locale: dateLocale(t.locale) })}</p>
      <h1 className="mt-2 font-serif text-[34px] leading-[1.08]">{a.title}</h1>
      {a.imageFileId && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/files/${a.imageFileId}`} alt={t("common.pictureFor", { title: a.title })} className="mt-5 w-full rounded-xl border border-sand-200" />
      )}
      <RichText text={a.body} className="mt-5 text-[17px] leading-relaxed text-sand-700" />
      {a.linkUrl && (
        <a href={a.linkUrl} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex h-12 items-center gap-2 rounded-lg bg-emerald-600 px-5 text-[15px] font-medium text-white hover:bg-emerald-700">
          {a.linkLabel || t("common.findOutMore")} <ExternalLink className="size-4" />
        </a>
      )}
    </article>
  );
}
