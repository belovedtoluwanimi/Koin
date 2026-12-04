import type { Metadata } from "next";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { ChurchSecurityForm } from "@/components/admin/security";
import { Badge, Card, PageHeader } from "@/components/ui/primitives";
import { formatDate } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { idleLabel, IDLE_TIMEOUTS, teamSecurity } from "@/server/services/security";

export const metadata: Metadata = { title: "Security" };

export default async function ChurchSecurityPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("users.manage")) return <AccessDenied what="security settings" />;
  const team = await teamSecurity(ctx);
  const sec = ctx.org.security ?? { requireTwoFactor: "off" as const, idleTimeoutMinutes: null };
  const withTwoStep = team.filter((m) => m.twoFactor).length;

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Security"
        description="Sign-in rules for everyone on your team. Each person manages their own two-step verification and devices in Your account → Security."
      />
      <Card className="p-5 sm:p-7">
        <ChurchSecurityForm
          slug={org}
          requireTwoFactor={sec.requireTwoFactor}
          idleTimeoutMinutes={sec.idleTimeoutMinutes}
          idleOptions={IDLE_TIMEOUTS.map((m) => ({ value: m === null ? "" : String(m), label: idleLabel(m) }))}
          youHaveTwoStep={!!ctx.user.twoFactor}
        />
      </Card>

      <Card className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sand-100 px-5 py-4">
          <div>
            <h2 className="font-semibold">Team</h2>
            <p className="text-[13px] text-sand-500">
              {withTwoStep} of {team.length} use two-step verification.
            </p>
          </div>
          <Link href="/account/security" className="text-[14px] font-medium text-emerald-700 hover:underline">
            Your own security settings →
          </Link>
        </div>
        <ul className="divide-y divide-sand-100" data-testid="team-security">
          {team.map((m) => (
            <li key={m.userId} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{m.name}</p>
                <p className="text-[13px] text-sand-500">
                  {m.roleName} · {m.lastActiveAt ? `last active ${formatDate(m.lastActiveAt)}` : "not active yet"}
                </p>
              </div>
              {m.twoFactor ? <Badge tone="emerald">Two-step on</Badge> : <Badge tone="neutral">Two-step off</Badge>}
            </li>
          ))}
        </ul>
      </Card>
      <p className="mt-4 text-[13px] text-sand-500">
        Sign-ins, two-step changes and security settings changes are recorded in the{" "}
        {ctx.can("audit.view") ? (
          <Link href={`/w/${org}/admin/audit`} className="text-emerald-700 hover:underline">
            Audit Log
          </Link>
        ) : (
          "Audit Log"
        )}
        .
      </p>
    </>
  );
}
