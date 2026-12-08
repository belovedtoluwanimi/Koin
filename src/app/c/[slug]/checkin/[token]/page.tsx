import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";
import { dateLocale } from "@/i18n/config";
import { rich } from "@/i18n/rich";
import { getT } from "@/i18n/server";
import { CheckinForm } from "@/components/public/checkin";
import { formatDate } from "@/lib/utils";
import { publicCheckin } from "@/server/services/checkin";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const org = await findPublicOrganization((await params).slug);
  const t = await getT(org?.language);
  return { title: org ? t("public.checkin.metaTitle", { name: org.name }) : t("common.notFound"), robots: { index: false } };
}

export default async function CheckinPage({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params;
  const org = await findPublicOrganization(slug);
  if (!org) notFound();
  const [occ, t] = await Promise.all([publicCheckin(org.id, token), getT(org.language)]);
  if (!occ) {
    return (
      <>
        <h1 className="font-serif text-[36px] leading-[1.05]">{t("public.checkin.closedTitle")}</h1>
        <p className="mt-3 text-[16px] text-sand-600">{t("public.checkin.closedBody")}</p>
      </>
    );
  }
  return (
    <>
      <p className="text-[13px] font-medium text-emerald-700">
        {occ.serviceName} · {formatDate(occ.date, { locale: dateLocale(t.locale) })}
      </p>
      <h1 className="mt-2 font-serif text-[40px] leading-[1.05] sm:text-[48px]">
        {rich(t("public.checkin.title"), { em: (c) => <em className="text-emerald-700">{c}</em> })}
      </h1>
      <p className="mt-3 mb-8 text-[16px] text-sand-600">{t("public.checkin.intro")}</p>
      <CheckinForm slug={org.slug} token={token} church={org.name} />
    </>
  );
}
