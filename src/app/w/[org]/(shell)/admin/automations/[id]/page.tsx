import type { Metadata } from "next";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { AutomationSwitch, DeleteAutomationButton } from "@/components/admin/automation-controls";
import { AutomationEditor } from "@/components/admin/automation-editor";
import { AutomationRuns } from "@/components/admin/automation-runs";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { requireOrgPage } from "@/server/authz/context";
import { automationOptions, getAutomation } from "@/server/services/automations";

export const metadata: Metadata = { title: "Automation" };

export default async function AutomationPage({ params, searchParams }: { params: Promise<{ org: string; id: string }>; searchParams: Promise<{ created?: string }> }) {
  const { org: slug, id } = await params;
  const { created } = await searchParams;
  const ctx = await requireOrgPage(slug);
  if (!ctx.can("automations.manage")) return <AccessDenied what="automations" />;
  const [{ automation: a, runs }, options] = await Promise.all([getAutomation(ctx, id), automationOptions(ctx)]);

  return (
    <>
      <PageHeader
        eyebrow={<Link href={`/w/${slug}/admin/automations`} className="hover:underline">Automations</Link>}
        title={a.name}
        description={created ? "Saved. It's switched off until you switch it on." : a.isEnabled ? "Switched on. It runs once for each person and event." : "Switched off. Nothing runs until you switch it on."}
        actions={
          <>
            <span className="flex items-center gap-2 text-sm">
              {a.isEnabled ? "On" : "Off"}
              <AutomationSwitch key={String(a.isEnabled)} slug={slug} id={a.id} name={a.name} enabled={a.isEnabled} />
            </span>
            <DeleteAutomationButton slug={slug} id={a.id} name={a.name} />
          </>
        }
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <AutomationEditor key={a.updatedAt.toISOString()} slug={slug} id={a.id} options={options} initial={{ name: a.name, trigger: a.trigger, conditions: a.conditions, steps: a.steps }} />
        <section aria-labelledby="history">
          <h2 id="history" className="mb-3 text-lg font-semibold">
            History
          </h2>
          {runs.length === 0 ? (
            <Card>
              <EmptyState title="Nothing has run yet" description="Each run shows who it was for and what every step did. Failed steps can be retried without repeating the ones that worked." />
            </Card>
          ) : (
            <AutomationRuns slug={slug} runs={runs} />
          )}
        </section>
      </div>
    </>
  );
}
