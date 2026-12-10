import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CopyValue } from "@/components/admin/integrations";
import { ActionForm } from "@/components/admin/kit";
import { KoinLogo } from "@/components/brand/logo";
import { PilotLinkForm } from "@/components/platform/pilot-form";
import { NotAllowed } from "@/components/platform/not-allowed";
import { PlatformNav } from "@/components/platform/platform-nav";
import { Badge, Card } from "@/components/ui/primitives";
import { PLANS } from "@/lib/plans";
import { formatDate } from "@/lib/utils";
import { getSessionUser } from "@/server/auth/session";
import { databaseLockOn } from "@/server/db";
import { canManagePilots, listPromos } from "@/server/services/billing";
import { checkStorageAction, revokePilotLinkAction } from "./actions";

export const metadata: Metadata = { title: "Pilot links", robots: { index: false } };

/** KOIN staff only (PLATFORM_ADMIN_EMAILS): special sign-up links for pilot churches. */
export default async function PlatformPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/platform");
  if (!canManagePilots(user)) return <NotAllowed email={user.email} verified={user.emailVerified} />;
  const [promos, lock] = await Promise.all([listPromos(), databaseLockOn().catch(() => null)]);

  return (
    <main className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
      <KoinLogo />
      <PlatformNav active="pilots" />
      <h1 className="mt-8 text-[28px] font-semibold tracking-tight">Pilot links</h1>
      <p className="mt-1.5 text-[15px] text-sand-600">
        Each link gives one church a paid plan free for a set time. Send each pilot church its own link; when they sign up (or apply it to an existing church), the free period starts.
      </p>

      <Card className="mt-8 p-5 sm:p-6">
        <h2 className="mb-4 font-semibold">New link</h2>
        <PilotLinkForm plans={PLANS.filter((p) => p.code !== "free").map((p) => ({ code: p.code, name: p.name }))} />
      </Card>

      <Card className="mt-8 p-5 sm:p-6" data-testid="database-lock">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-semibold">Database lock between churches</h2>
          {lock ? <Badge tone={lock.on ? "emerald" : "danger"}>{lock.on ? "On" : "Off"}</Badge> : <Badge>Unknown</Badge>}
        </div>
        <p className="mt-1 text-[14px] text-sand-600">
          {lock?.on
            ? `KOIN uses the database account "${lock.role}", which can't skip row-level security, so the database itself keeps each church's records apart, as well as KOIN's own checks.`
            : `KOIN uses the database account "${lock?.role ?? "unknown"}", which can skip row-level security. KOIN's own checks still keep churches apart, but the database's second wall is off. Set up a restricted account in APP_DATABASE_URL.`}
        </p>
      </Card>

      <Card className="mt-8 p-5 sm:p-6" data-testid="storage-check">
        <h2 className="font-semibold">File storage</h2>
        <p className="mt-1 mb-4 text-[14px] text-sand-600">Tries a real upload to the bucket (Cloudflare R2) with a tiny test file, then deletes it. Use it after changing the STORAGE_* settings in Vercel and redeploying.</p>
        <ActionForm action={checkStorageAction} submit="Test file storage" submitVariant="secondary" />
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
