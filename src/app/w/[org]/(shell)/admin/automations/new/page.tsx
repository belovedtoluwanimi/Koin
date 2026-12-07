import type { Metadata } from "next";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { AutomationEditor } from "@/components/admin/automation-editor";
import { PageHeader } from "@/components/ui/primitives";
import { requireOrgPage } from "@/server/authz/context";
import { automationOptions } from "@/server/services/automations";

export const metadata: Metadata = { title: "New automation" };

export default async function NewAutomationPage({ params }: { params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const ctx = await requireOrgPage(slug);
  if (!ctx.can("automations.manage")) return <AccessDenied what="automations" />;
  const options = await automationOptions(ctx);
  return (
    <>
      <PageHeader
        eyebrow={<Link href={`/w/${slug}/admin/automations`} className="hover:underline">Automations</Link>}
        title="New automation"
        description="It starts switched off. Save it, check it, then switch it on."
      />
      <div className="max-w-3xl">
        <AutomationEditor slug={slug} id={null} options={options} initial={{ name: "", trigger: "visitor_created", conditions: {}, steps: [] }} />
      </div>
    </>
  );
}
