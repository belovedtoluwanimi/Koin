import { Laptop, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SignOutDevice, SignOutOthers, TwoFactorManage, TwoFactorSetup } from "@/components/account/security";
import { PasswordForm } from "@/components/auth/forms";
import { KoinLogo } from "@/components/brand/logo";
import { Badge, Card } from "@/components/ui/primitives";
import { formatDate } from "@/lib/utils";
import { listMyOrganizations, requireUserPage } from "@/server/authz/context";
import { listDevices, twoFactorStatus } from "@/server/services/security";

export const metadata: Metadata = { title: "Security", robots: { index: false } };

function ago(d: Date) {
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 10) return "Active now";
  if (mins < 60) return `Active ${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `Active ${hours} hour${hours === 1 ? "" : "s"} ago`;
  return `Last active ${formatDate(d)}`;
}

/** Your account's sign-in security: two-step verification, signed-in devices and password. Works across every church you belong to. */
export default async function SecurityPage({ searchParams }: { searchParams: Promise<{ required?: string }> }) {
  const user = await requireUserPage("/account/security");
  const { required } = await searchParams;
  const [status, devices, orgs] = await Promise.all([twoFactorStatus(user.id), listDevices(user), listMyOrganizations(user.id)]);
  const requiredBy = required ? orgs.find((o) => o.slug === required) : undefined;
  const back = orgs[0] ? `/w/${requiredBy && status.enabled ? requiredBy.slug : orgs[0].slug}` : "/app";

  return (
    <main className="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-10">
      <div className="flex items-center justify-between">
        <Link href="/app" aria-label="KOIN">
          <KoinLogo />
        </Link>
        {!(requiredBy && !status.enabled) && (
          <Link href={back} className="text-[14px] font-medium text-emerald-700 hover:underline">
            Back to your church →
          </Link>
        )}
      </div>
      <h1 className="mt-10 text-[30px] font-semibold tracking-tight">Security</h1>
      <p className="mt-1.5 text-[15px] text-sand-600">Signed in as {user.email}. These settings protect your account in every church you belong to.</p>

      {requiredBy && !status.enabled && (
        <div role="alert" className="mt-6 flex items-start gap-3 rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-[14px] text-warning" data-testid="two-factor-required">
          <ShieldAlert className="mt-0.5 size-5 shrink-0" />
          <p>
            <strong>{requiredBy.name}</strong> requires two-step verification to keep its information safe. Turn it on below to continue to your church.
          </p>
        </div>
      )}
      {requiredBy && status.enabled && (
        <div role="status" className="mt-6 rounded-lg bg-success-soft px-4 py-3 text-[14px] text-success">
          You&apos;re all set. <Link href={`/w/${requiredBy.slug}`} className="font-semibold underline">Continue to {requiredBy.name}</Link>.
        </div>
      )}

      <Card className="mt-8 p-5 sm:p-7">
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-semibold">Two-step verification</h2>
          {status.enabled ? <Badge tone="emerald">On since {formatDate(status.enabledAt!)}</Badge> : <Badge tone="neutral">Off</Badge>}
        </div>
        {status.enabled ? <TwoFactorManage backupCodesLeft={status.backupCodesLeft} /> : <TwoFactorSetup />}
      </Card>

      <Card className="mt-6 p-5 sm:p-7">
        <h2 className="text-lg font-semibold">Signed-in devices</h2>
        <p className="mt-1 text-[14px] text-sand-600">
          Every phone, tablet and computer where you&apos;re signed in. If you don&apos;t recognise one, sign it out and change your password.
        </p>
        <ul className="mt-5 divide-y divide-sand-100 border-y border-sand-100" data-testid="devices">
          {devices.map((d) => (
            <li key={d.handle} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3.5">
              <Laptop className="size-5 shrink-0 text-sand-500" />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {d.device}
                  {d.current && <Badge tone="emerald">This device</Badge>}
                </p>
                <p className="text-[13px] text-sand-500">
                  {d.current ? "Active now" : ago(d.lastSeenAt)} · IP {d.ipAddress ?? "unknown"} · signed in {formatDate(d.createdAt)}
                </p>
              </div>
              {!d.current && <SignOutDevice device={d.handle} />}
            </li>
          ))}
        </ul>
        <div className="mt-5">
          <SignOutOthers />
        </div>
      </Card>

      <Card className="mt-6 p-5 sm:p-7">
        <h2 className="text-lg font-semibold">Password</h2>
        <p className="mt-1 mb-5 text-[14px] text-sand-600">Changing your password signs you out on every other device.</p>
        <div className="max-w-md">
          <PasswordForm />
        </div>
      </Card>
    </main>
  );
}
