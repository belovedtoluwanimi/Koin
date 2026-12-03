import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/admin/kit";
import { getSessionUser } from "@/server/auth/session";
import { churchesForPromo, lookupPromo } from "@/server/services/billing";
import { claimPromoAction, useForChurchAction } from "./actions";

export const metadata: Metadata = { title: "Join the KOIN pilot", robots: { index: false } };

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code: raw } = await params;
  const code = decodeURIComponent(raw).toUpperCase();
  const check = await lookupPromo(code);

  if (!check.ok) {
    return (
      <>
        <h1 className="text-[28px] font-semibold tracking-tight">This link can&apos;t be used</h1>
        <p className="mt-2 text-[15px] text-sand-600">{check.reason}</p>
        <p className="mt-8 text-sm">
          <Link href="/signup" className="font-medium text-emerald-700 hover:underline">
            Start with KOIN anyway
          </Link>{" "}
          — the Free plan needs no card.
        </p>
      </>
    );
  }

  const { promo, planName } = check;
  const user = await getSessionUser();
  const churches = user ? await churchesForPromo(user.id) : [];
  const months = promo.freeMonths === 12 ? "one year" : `${promo.freeMonths} months`;

  return (
    <>
      <p className="mb-3 text-[13px] font-medium text-emerald-700">KOIN pilot · {promo.label}</p>
      <h1 className="text-[28px] font-semibold leading-tight tracking-tight">You&apos;re invited: {months} of KOIN, free.</h1>
      <p className="mt-2 text-[15px] text-sand-600">
        Your church gets the full <strong className="text-ink">{planName}</strong> plan free for {months}. No card, no commitment — just help us make KOIN
        the best way for churches to make sure no one walks alone.
      </p>
      <ul className="mt-5 flex flex-col gap-1.5 text-[14px] text-sand-700">
        <li>✓ Follow-up, care, prayer, groups, discipleship and attendance</li>
        <li>✓ WhatsApp messages and broadcasts</li>
        <li>✓ We&apos;ll remind you well before the free period ends</li>
      </ul>

      <div className="mt-8 flex flex-col gap-3">
        {churches.map((c) => (
          <ActionForm key={c.id} action={useForChurchAction} values={{ code, slug: c.slug }} submit={`Use it for ${c.name}`} />
        ))}
        {user ? (
          <ActionForm action={claimPromoAction} values={{ code, to: "onboarding" }} submit={churches.length ? "Set up a new church instead" : "Set up your church"} submitVariant={churches.length ? "secondary" : "primary"} />
        ) : (
          <>
            <ActionForm action={claimPromoAction} values={{ code, to: "signup" }} submit="Create your account" />
            <ActionForm action={claimPromoAction} values={{ code, to: "login" }} submit="I already have an account" submitVariant="secondary" />
          </>
        )}
      </div>
    </>
  );
}
