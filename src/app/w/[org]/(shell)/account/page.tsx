import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { PasswordForm, ProfileForm } from "@/components/auth/forms";
import { PreferencesForm } from "@/components/admin/preferences";
import { Section } from "@/components/admin/section";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { Badge, PageHeader } from "@/components/ui/primitives";
import { NOTIFICATION_TYPES } from "@/lib/constants";
import { requireOrgPage } from "@/server/authz/context";
import { getPreferences } from "@/server/services/notifications";

export const metadata: Metadata = { title: "Your account" };

export default async function AccountPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  const prefs = await getPreferences(ctx);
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
          <PreferencesForm slug={org} types={NOTIFICATION_TYPES.map((t) => ({ key: t.key, label: t.label }))} prefs={prefs} />
        </Section>
        <Section title="Sessions" description="Keeping your account safe.">
          <p className="flex items-start gap-2 text-sm text-sand-600">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            Sessions last 30 days and renew while you use KOIN. Signing out, resetting or changing your password ends sessions immediately.
          </p>
        </Section>
      </div>
    </>
  );
}
