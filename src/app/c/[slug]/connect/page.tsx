import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ConnectCard } from "@/components/public/forms";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";
import { getT } from "@/i18n/server";
import { rich } from "@/i18n/rich";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const org = await findPublicOrganization((await params).slug);
  const t = await getT(org?.language);
  return { title: org ? t("public.connect.metaTitle", { name: org.name }) : t("common.notFound"), robots: { index: false } };
}

export default async function ConnectPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ src?: string }> }) {
  const { slug } = await params;
  const { src } = await searchParams;
  const org = await findPublicOrganization(slug);
  if (!org) notFound();
  const t = await getT(org.language);
  return (
    <>
      <h1 className="font-serif text-[40px] leading-[1.05] sm:text-[48px]">
        {rich(t("public.connect.title"), { em: (c) => <em className="text-emerald-700">{c}</em> })}
      </h1>
      <p className="mt-3 mb-8 text-[16px] text-sand-600">{t("public.connect.intro", { name: org.name })}</p>
      <ConnectCard slug={org.slug} church={org.name} src={src === "qr" ? "qr" : undefined} />
    </>
  );
}
