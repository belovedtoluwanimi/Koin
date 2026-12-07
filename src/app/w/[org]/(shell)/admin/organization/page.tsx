import type { Metadata } from "next";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { AutomationForm, LogoForm, MinistriesForm, OrgProfileForm, ScriptsForm, SettingsForm, StagesEditor } from "@/components/admin/organization";
import { PublicLinks } from "@/components/admin/public-links";
import { Section } from "@/components/admin/section";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/primitives";
import { DEFAULT_MINISTRIES } from "@/lib/constants";
import { fileUrl } from "@/lib/files";
import { SYSTEM_ROLES } from "@/lib/permissions";
import { requireOrgPage } from "@/server/authz/context";
import { env } from "@/server/env";
import { getVisitorAutomation } from "@/server/services/automations";
import { listStages } from "@/server/services/followup";
import { getOrganizationProfile } from "@/server/services/organizations";

export const metadata: Metadata = { title: "Church settings" };

export default async function OrganizationPage({ params }: { params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const ctx = await requireOrgPage(slug);
  if (!ctx.can("organization.manage")) return <AccessDenied what="church settings" />;
  const [{ org, settings }, stages, automation] = await Promise.all([getOrganizationProfile(ctx), listStages(ctx), getVisitorAutomation(ctx)]);
  const roleOptions = Object.entries(SYSTEM_ROLES)
    .filter(([k]) => k !== "owner")
    .map(([key, r]) => ({ key, name: r.name }));

  return (
    <>
      <PageHeader eyebrow="Administration" title="Church settings" description="Your church profile, how KOIN pays attention on your behalf, and your public forms." />
      <div className="rounded-lg border border-sand-200 bg-surface p-5 shadow-card sm:p-8">
        <Section title="Church profile" description="Contact details and how your church appears on public forms.">
          <OrgProfileForm
            slug={slug}
            org={{
              name: org.name,
              description: org.description,
              address: org.address,
              city: org.city,
              country: org.country,
              timezone: org.timezone,
              phone: org.phone,
              email: org.email,
              website: org.website,
              size: org.size,
              churchType: org.churchType,
              socialLinks: org.socialLinks ?? {},
            }}
          />
        </Section>
        <Section title="Logo" description="Shown in your workspace and on your public connect card.">
          <LogoForm slug={slug} logoUrl={fileUrl(org.logoFileId)} />
        </Section>
        <Section title="Attention & care settings" description="These thresholds shape the gentle prompts on your dashboard. They assist pastoral judgment — they never replace it.">
          <SettingsForm slug={slug} settings={settings} />
        </Section>
        <Section title="Ministries" description="Used to tag people and organise your teams.">
          <MinistriesForm slug={slug} selected={settings.ministries} options={DEFAULT_MINISTRIES} />
        </Section>
        <Section id="journey" title="Follow-up journey" description="The stages a visitor moves through as they connect with your church.">
          <StagesEditor slug={slug} stages={stages.map((s) => ({ id: s.id, name: s.name, milestone: s.milestone }))} />
        </Section>
        <Section id="scripts" title="Call scripts" description="What to say at each stage. Your team sees the script on their call list. {{first_name}} becomes the person's name.">
          <ScriptsForm slug={slug} stages={stages.map((s) => ({ id: s.id, name: s.name, script: s.script, isFinal: s.isFinal }))} />
        </Section>
        <Section id="automation" title="New visitor automation" description="Make sure every visitor is welcomed — even on your busiest Sunday.">
          <AutomationForm slug={slug} config={automation.config} templates={automation.templates} roles={roleOptions} />
        </Section>
        <Section id="forms" title="Public forms & QR codes" description="Print the QR codes on your bulletin or screens. Responses go straight into your follow-up and prayer inboxes.">
          <PublicLinks baseUrl={env().NEXT_PUBLIC_APP_URL.replace(/\/$/, "")} slug={slug} enabled={settings.publicFormsEnabled} />
        </Section>
      </div>

      <section aria-labelledby="danger-zone" className="mt-8 rounded-lg border border-danger/30 bg-surface p-5 sm:p-6" data-testid="danger-zone">
        <h2 id="danger-zone" className="font-semibold text-danger">
          Danger zone
        </h2>
        <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-[14px] text-sand-600">
            <p className="font-medium text-ink">Delete this church</p>
            <p>
              {ctx.membership.isOwner
                ? "Closes the workspace for everyone now, and erases all its information after 30 days. You can cancel until then."
                : "Only the church's owner can delete it."}
            </p>
          </div>
          {ctx.membership.isOwner && (
            <Button asChild variant="danger">
              <Link href={`/w/${slug}/admin/delete`}>Delete church…</Link>
            </Button>
          )}
        </div>
      </section>
    </>
  );
}
