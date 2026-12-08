import { CircleCheck, Clock, CircleX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";
import { formatMoney } from "@/lib/money";
import { completeGift } from "@/server/services/online-giving";

export const metadata: Metadata = { title: "Thank you", robots: { index: false } };

/** Paystack sends the giver back here with ?reference=…; the gift is checked with Paystack before anything is shown or recorded. */
export default async function GiveThanks({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ reference?: string; trxref?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const org = await findPublicOrganization(slug);
  if (!org) notFound();
  const result = await completeGift(org.id, String(sp.reference ?? sp.trxref ?? ""));
  const again = (
    <Link href={`/c/${slug}/give`} className="mt-8 inline-block text-[15px] font-medium text-emerald-700 hover:underline">
      Back to the give page
    </Link>
  );
  if (result.status === "paid") {
    return (
      <div className="animate-rise">
        <CircleCheck className="size-12 text-emerald-600" />
        <h1 className="mt-4 font-serif text-[40px] leading-[1.05]">Thank you, {result.name.split(" ")[0]}.</h1>
        <p className="mt-3 text-[16px] text-sand-600">
          Your gift of <strong className="text-ink">{formatMoney(result.amountMinor, result.currency)}</strong> to {result.fundName} at {result.churchName} has been received. A
          receipt is on its way to your email.
        </p>
        <Link href={`/c/${slug}`} className="mt-8 inline-block text-[15px] font-medium text-emerald-700 hover:underline">
          Back to {result.churchName}
        </Link>
      </div>
    );
  }
  if (result.status === "failed") {
    return (
      <div className="animate-rise">
        <CircleX className="size-12 text-danger" />
        <h1 className="mt-4 font-serif text-[40px] leading-[1.05]">The payment didn&apos;t go through.</h1>
        <p className="mt-3 text-[16px] text-sand-600">{result.reason ? `Paystack said: ${result.reason}. ` : ""}No money was taken. You&apos;re welcome to try again.</p>
        {again}
      </div>
    );
  }
  if (result.status === "pending") {
    return (
      <div className="animate-rise">
        <Clock className="size-12 text-sand-500" />
        <h1 className="mt-4 font-serif text-[40px] leading-[1.05]">We&apos;re still confirming your gift.</h1>
        <p className="mt-3 text-[16px] text-sand-600">
          {result.reason ?? "Paystack hasn't confirmed the payment yet."} If you were charged, the gift will be recorded as soon as Paystack confirms it, and you&apos;ll get a
          receipt by email. Please don&apos;t pay again.
        </p>
      </div>
    );
  }
  return (
    <div className="animate-rise">
      <h1 className="font-serif text-[40px] leading-[1.05]">We couldn&apos;t find that gift.</h1>
      {again}
    </div>
  );
}
