import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { PasswordForm, ProfileForm } from "@/components/auth/forms";
import { PreferencesForm, WhatsAppNumberForm } from "@/components/admin/preferences";
import { Section } from "@/components/admin/section";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { Badge, PageHeader } from "@/components/ui/primitives";
import { NOTIFICATION_TYPES, NOTIFICATION_TYPES_NOT_SENT, WHATSAPP_NOTIFICATION_TYPES } from "@/lib/constants";
import { requireOrgPage } from "@/server/authz/context";
import { getPreferences } from "@/server/services/notifications";
import { teamWhatsAppStatus } from "@/server/services/team-whatsapp";
import { PushSettings } from "@/components/app/push";
import { listPushDevices, vapidKeys } from "@/server/services/push";

export const metadata: Metadata = { title: "Your account" };

export default async function AccountPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  const [prefs, wa, devices] = await Promise.all([getPreferences(ctx), teamWhatsAppStatus(ctx), listPushDevices(ctx)]);
  return (
    <>
      <PageHeader title="Your account" description={`Signed in as ${ctx.user.email}.`} />
      <div className="rounded-lg border border-sand-200 bg-surface p-5 shadow-card sm:p-8">
        <Section title="Profile" description="How your name appears to your team.">
          <div className="max-w-md">
            <ProfileForm name={ctx.user.name} />
          </div>
        </Section>
        <Section title={`Your access at ${ctx.org.name}`} description="Set by your church administrators.">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge tone={ctx.membership.isOwner ? "dark" : "emerald"}>{ctx.membership.roleName}</Badge>
            {ctx.membership.title && <span className="text-sand-600">{ctx.membership.title}</span>}
            <span className="text-sand-500">· {ctx.permissions.size} permissions</span>
          </div>
        </Section>
        <Section id="appearance" title="Appearance" description="Saved to your account, so it follows you to every device.">
          <ThemeSwitcher />
        </Section>
        <Section title="Password" description="Changing your password signs you out on every other device.">
          <div className="max-w-md">
            <PasswordForm />
          </div>
        </Section>
        <Section id="notifications" title="Notifications" description={`Choose how you hear about work at ${ctx.org.name}.`}>
          <div className="flex flex-col gap-6">
            <PushSettings
              slug={org}
              publicKey={vapidKeys()?.publicKey ?? null}
              devices={devices.map((d) => ({ ...d, createdAt: d.createdAt.toISOString(), lastSentAt: d.lastSentAt?.toISOString() ?? null }))}
            />
            <WhatsAppNumberForm slug={org} phone={wa.phone} connected={wa.connected} />
            <PreferencesForm
              slug={org}
              types={NOTIFICATION_TYPES.filter((t) => !NOTIFICATION_TYPES_NOT_SENT.includes(t.key)).map((t) => ({ key: t.key, label: t.label }))}
              prefs={prefs}
              whatsappTypes={wa.connected && wa.phone ? WHATSAPP_NOTIFICATION_TYPES : []}
              showPush={devices.length > 0}
            />
          </div>
        </Section>
        <Section id="security" title="Security" description="Two-step verification and the devices you're signed in on.">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <ShieldCheck className="size-4 shrink-0 text-emerald-600" />
            {ctx.user.twoFactor ? <Badge tone="emerald">Two-step verification on</Badge> : <Badge tone="neutral">Two-step verification off</Badge>}
            <Link href="/account/security" className="font-medium text-emerald-700 hover:underline">
              Manage security →
            </Link>
          </div>
        </Section>
      </div>
    </>
  );
}
