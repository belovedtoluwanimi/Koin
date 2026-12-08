import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";
import { GiveForm } from "@/components/public/give-form";
import { publicGiving } from "@/server/services/online-giving";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const org = await findPublicOrganization((await params).slug);
  return { title: org ? `Give · ${org.name}` : "Not found", robots: { index: false } };
}

export default async function GivePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ fund?: string }> }) {
  const { slug } = await params;
  const { fund } = await searchParams;
  const org = await findPublicOrganization(slug);
  if (!org) notFound();
  const giving = await publicGiving(org.id);
  return (
    <>
      <h1 className="font-serif text-[40px] leading-[1.05] sm:text-[48px]">
        Give to <em className="text-emerald-700">{org.name}.</em>
      </h1>
      {giving ? (
        <>
          <p className="mt-3 mb-8 text-[16px] text-sand-600">Thank you for your generosity. Your gift goes straight to {org.name}&apos;s own account.</p>
          {giving.testMode && (
            <p className="mb-6 rounded-md bg-warning-soft px-4 py-3 text-sm text-warning">Test mode: no real money will be taken. Use one of Paystack&apos;s test cards.</p>
          )}
          <GiveForm slug={org.slug} funds={giving.funds} fund={fund} />
        </>
      ) : (
        <p className="mt-4 text-[16px] text-sand-600">{org.name} isn&apos;t taking gifts online at the moment. Please speak to someone at church about giving.</p>
      )}
    </>
  );
}
