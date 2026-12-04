import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CopyValue } from "@/components/admin/integrations";
import { ActionForm } from "@/components/admin/kit";
import { KoinLogo } from "@/components/brand/logo";
import { PilotLinkForm } from "@/components/platform/pilot-form";
import { Badge, Card } from "@/components/ui/primitives";
import { PLANS } from "@/lib/plans";
import { formatDate } from "@/lib/utils";
import { getSessionUser } from "@/server/auth/session";
import { canManagePilots, listPromos } from "@/server/services/billing";
import { revokePilotLinkAction } from "./actions";

export const metadata: Metadata = { title: "Pilot links", robots: { index: false } };

/** KOIN staff only (PLATFORM_ADMIN_EMAILS): special sign-up links for pilot churches. */
export default async function PlatformPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/platform");
  if (!canManagePilots(user)) return <NotAllowed email={user.email} verified={user.emailVerified} />;
  const promos = await listPromos();

  return (
    <main className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
      <KoinLogo />
      <h1 className="mt-8 text-[28px] font-semibold tracking-tight">Pilot links</h1>
      <p className="mt-1.5 text-[15px] text-sand-600">
        Each link gives one church a paid plan free for a set time. Send each pilot church its own link; when they sign up (or apply it to an existing church), the free period starts.
      </p>

      <Card className="mt-8 p-5 sm:p-6">
        <h2 className="mb-4 font-semibold">New link</h2>
        <PilotLinkForm plans={PLANS.filter((p) => p.code !== "free").map((p) => ({ code: p.code, name: p.name }))} />
      </Card>

      <ul className="mt-8 flex flex-col gap-3">
        {promos.map((p) => {
          const live = !p.revokedAt && (!p.expiresAt || p.expiresAt > new Date()) && p.redemptionCount < p.maxRedemptions;
          return (
            <li key={p.code}>
              <Card className="p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="font-semibold">{p.label}</h3>
                  <Badge tone={live ? "emerald" : "neutral"}>{p.revokedAt ? "Switched off" : live ? "Ready to use" : p.redemptionCount >= p.maxRedemptions ? "Used" : "Expired"}</Badge>
                  <span className="text-[13px] text-sand-500">
                    {PLANS.find((x) => x.code === p.planCode)?.name} · {p.freeMonths} months free · used {p.redemptionCount} of {p.maxRedemptions}
                    {p.expiresAt && ` · link expires ${formatDate(p.expiresAt)}`}
                  </span>
                </div>
                <div className="mt-3">
                  <CopyValue value={p.link} label="Pilot link" />
                </div>
                {p.churches.length > 0 && (
                  <ul className="mt-3 text-[13px] text-sand-600">
                    {p.churches.map((c) => (
                      <li key={c.slug}>
                        {c.church} joined {formatDate(c.at)} · free until {formatDate(c.freeUntil)}
                      </li>
                    ))}
                  </ul>
                )}
                {live && (
                  <div className="mt-3">
                    <ActionForm action={revokePilotLinkAction} values={{ code: p.code }} submit="Switch off" submitVariant="ghost" />
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ul>
    </main>
  );
}

/** Shown instead of a blank "not found", so it's clear what to switch on. */
function NotAllowed({ email, verified }: { email: string; verified: boolean }) {
  return (
    <main className="mx-auto max-w-2xl px-5 py-10 sm:px-8">
      <KoinLogo />
      <h1 className="mt-8 text-[28px] font-semibold tracking-tight">Pilot links are for the KOIN team</h1>
      <p className="mt-3 text-[15px] text-sand-600">
        You&apos;re signed in as <strong>{email}</strong>, which isn&apos;t on the KOIN team list yet.
      </p>
      <Card className="mt-6 p-5 sm:p-6" data-testid="platform-not-allowed">
        <h2 className="font-semibold">To give this account access</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-[14px] text-sand-700">
          {!verified && <li>Verify this email address first (check your inbox for the KOIN verification email).</li>}
          <li>
            In Vercel, open the project → Settings → Environment Variables and add <code className="rounded bg-sand-100 px-1">PLATFORM_ADMIN_EMAILS</code> with this
            email as the value. Separate several emails with commas.
          </li>
          <li>Redeploy (Deployments → ⋯ → Redeploy), then reload this page.</li>
        </ol>
      </Card>
      <p className="mt-6 text-[14px]">
        <Link href="/app" className="font-medium text-emerald-700 hover:underline">Back to your church</Link>
      </p>
    </main>
  );
}
