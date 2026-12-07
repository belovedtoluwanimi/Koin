import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";
import { CheckinForm } from "@/components/public/checkin";
import { formatDate } from "@/lib/utils";
import { publicCheckin } from "@/server/services/checkin";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const org = await findPublicOrganization((await params).slug);
  return { title: org ? `Check in at ${org.name}` : "Not found", robots: { index: false } };
}

export default async function CheckinPage({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params;
  const org = await findPublicOrganization(slug);
  if (!org) notFound();
  const occ = await publicCheckin(org.id, token);
  if (!occ) {
    return (
      <>
        <h1 className="font-serif text-[36px] leading-[1.05]">Check-in has closed</h1>
        <p className="mt-3 text-[16px] text-sand-600">This link was for one service and has closed. If you&apos;re at church today, ask an usher for today&apos;s code. Welcome!</p>
      </>
    );
  }
  return (
    <>
      <p className="text-[13px] font-medium text-emerald-700">
        {occ.serviceName} · {formatDate(occ.date)}
      </p>
      <h1 className="mt-2 font-serif text-[40px] leading-[1.05] sm:text-[48px]">
        Good to see <em className="text-emerald-700">you.</em>
      </h1>
      <p className="mt-3 mb-8 text-[16px] text-sand-600">Check in with your phone number. It takes a few seconds.</p>
      <CheckinForm slug={org.slug} token={token} church={org.name} />
    </>
  );
}
