import { AccessDenied } from "@/components/app/access-denied";
import { BroadcastForm } from "@/components/messages/broadcast";
import { Card, PageHeader } from "@/components/ui/primitives";
import { requireOrgPage } from "@/server/authz/context";
import { emailConfigured } from "@/server/email";
import { audienceOptions } from "@/server/services/broadcasts";
import { listTemplates } from "@/server/services/messaging";

export const metadata = { title: "New broadcast" };

export default async function NewBroadcastPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("messages.manage") || !ctx.can("messages.send")) return <AccessDenied what="broadcasts" />;
  const [opts, templates] = await Promise.all([audienceOptions(ctx), listTemplates(ctx)]);
  return (
    <div className="animate-rise">
      <PageHeader eyebrow="Broadcasts" title="New broadcast" description="Choose who it's for, write it once, and each person gets it addressed to them by name." />
      <Card className="p-5 sm:p-6">
        <BroadcastForm slug={org} templates={templates} groups={opts.groups} tags={opts.tags} ministries={opts.ministries} emailOn={emailConfigured()} />
      </Card>
    </div>
  );
}
