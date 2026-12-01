import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PrayerForm } from "@/components/public/forms";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const org = await findPublicOrganization((await params).slug);
  return { title: org ? `Prayer · ${org.name}` : "Not found", robots: { index: false } };
}

export default async function PrayerPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ src?: string }> }) {
  const { slug } = await params;
  const { src } = await searchParams;
  const org = await findPublicOrganization(slug);
  if (!org) notFound();
  return (
    <>
      <h1 className="font-serif text-[40px] leading-[1.05] sm:text-[48px]">
        How can we <em className="text-emerald-700">pray for you?</em>
      </h1>
      <p className="mt-3 mb-8 text-[16px] text-sand-600">Your request goes only to the people you choose at {org.name}.</p>
      <PrayerForm slug={org.slug} church={org.name} src={src === "qr" ? "qr" : undefined} />
    </>
  );
}
