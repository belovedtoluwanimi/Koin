import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ConnectCard } from "@/components/public/forms";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const org = await findPublicOrganization((await params).slug);
  return { title: org ? `Connect with ${org.name}` : "Not found", robots: { index: false } };
}

export default async function ConnectPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ src?: string }> }) {
  const { slug } = await params;
  const { src } = await searchParams;
  const org = await findPublicOrganization(slug);
  if (!org) notFound();
  return (
    <>
      <h1 className="font-serif text-[40px] leading-[1.05] sm:text-[48px]">
        We&apos;re so glad <em className="text-emerald-700">you&apos;re here.</em>
      </h1>
      <p className="mt-3 mb-8 text-[16px] text-sand-600">Tell us a little about yourself and someone from {org.name} will reach out.</p>
      <ConnectCard slug={org.slug} church={org.name} src={src === "qr" ? "qr" : undefined} />
    </>
  );
}
