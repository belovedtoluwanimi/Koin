import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getPublicChurch } from "@/app/c/[slug]/org";
import { RichText } from "@/components/announcements/rich-text";
import { dateLocale } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { formatDate } from "@/lib/utils";
import { runInTenant } from "@/server/db";
import { appUrl } from "@/server/email";
import { publicAnnouncement } from "@/server/services/announcements";

const load = cache(async (slug: string, id: string) => {
  const org = await getPublicChurch(slug);
  if (!org) return null;
  const a = await runInTenant(org.id, null, (tx) => publicAnnouncement(tx, org.id, id));
  return a ? { org, a } : null;
});

/** Shared WhatsApp links show the flyer and title as the link preview. */
export async function generateMetadata({ params }: { params: Promise<{ slug: string; id: string }> }): Promise<Metadata> {
  const { slug, id } = await params;
  const r = await load(slug, id);
  if (!r) return { title: (await getT())("common.notFound"), robots: { index: false } };
  const image = r.a.imageFileId ? appUrl(`/api/files/${r.a.imageFileId}`) : undefined;
  const description = r.a.body.replace(/[*_]/g, "").slice(0, 180);
  return {
    title: `${r.a.title} · ${r.org.name}`,
    description,
    robots: { index: false },
    openGraph: { title: r.a.title, description, siteName: r.org.name, type: "article", images: image ? [{ url: image }] : undefined },
    twitter: { card: image ? "summary_large_image" : "summary", title: r.a.title, description, images: image ? [image] : undefined },
  };
}

export default async function PublicAnnouncementPage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const r = await load(slug, id);
  if (!r) notFound();
  const { org, a } = r;
  const t = await getT(org.language);
  return (
    <article>
      <p className="text-[12px] font-semibold tracking-[0.14em] text-emerald-700 uppercase">{t("public.announcement.label", { date: formatDate(a.createdAt, { locale: dateLocale(t.locale) }) })}</p>
      <h1 className="mt-3 font-serif text-[36px] leading-[1.08] sm:text-[44px]">{a.title}</h1>
      {a.imageFileId && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/files/${a.imageFileId}`} alt={t("common.pictureFor", { title: a.title })} className="mt-6 w-full rounded-xl border border-sand-200" />
      )}
      <RichText text={a.body} className="mt-6 text-[17px] leading-relaxed text-sand-700" />
      {a.linkUrl && (
        <a href={a.linkUrl} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex h-12 items-center gap-2 rounded-lg bg-emerald-600 px-5 text-[15px] font-medium text-white hover:bg-emerald-700">
          {a.linkLabel || t("common.findOutMore")} <ExternalLink className="size-4" />
        </a>
      )}
      <p className="mt-10 text-[14px] text-sand-500">{t("public.announcement.from", { name: org.name })}</p>
    </article>
  );
}
