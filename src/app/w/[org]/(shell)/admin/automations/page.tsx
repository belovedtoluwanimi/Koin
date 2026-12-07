import type { Metadata } from "next";
import { Plus, Workflow } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { AutomationSwitch } from "@/components/admin/automation-controls";
import { AutomationRuns } from "@/components/admin/automation-runs";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { stepLabel, triggerInfo } from "@/lib/automations";
import { plural } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { listAutomations, recentRuns } from "@/server/services/automations";

export const metadata: Metadata = { title: "Automations" };

export default async function AutomationsPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ view?: string }> }) {
  const { org: slug } = await params;
  const { view } = await searchParams;
  const ctx = await requireOrgPage(slug);
  if (!ctx.can("automations.manage")) return <AccessDenied what="automations" />;
  const [list, runs] = await Promise.all([listAutomations(ctx), recentRuns(ctx, 50)]);
  const shownRuns = view === "failed" ? runs.filter((r) => r.status === "failed") : runs;
  const base = `/w/${slug}/admin/automations`;

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Automations"
        description="When something happens, KOIN does the next thing for you: sends a message, gives someone a task or tells a leader. Each one runs once per person and event."
        actions={
          <Button asChild>
            <Link href={`${base}/new`}>
              <Plus /> New automation
            </Link>
          </Button>
        }
      />

      <ul className="mb-10 flex flex-col gap-2">
        {list.map((a) => (
          <li key={a.id} className="flex flex-col gap-3 rounded-lg border border-sand-200 bg-surface p-4 shadow-card sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2">
                <Link href={`${base}/${a.id}`} className="text-[15px] font-medium hover:underline">
                  {a.name}
                </Link>
                {a.starterKey && <Badge>Ready-made</Badge>}
                {a.failed > 0 && <Badge tone="danger">{plural(a.failed, "failure")}</Badge>}
              </p>
              <p className="mt-0.5 text-[13px] text-sand-500">
                When: {triggerInfo(a.trigger)?.short ?? a.trigger} · Then: {a.steps.map((s) => stepLabel(s.type).toLowerCase()).join(", then ") || "nothing yet"}
              </p>
              <p className="text-[13px] text-sand-500">{a.runs ? `Ran ${plural(a.runs, "time")} in the last 30 days` : "Not run in the last 30 days"}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[13px] text-sand-500">{a.isEnabled ? "On" : "Off"}</span>
              <AutomationSwitch slug={slug} id={a.id} name={a.name} enabled={a.isEnabled} />
            </div>
          </li>
        ))}
      </ul>

      <section aria-labelledby="runs">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="runs" className="text-lg font-semibold">
            Recent runs
          </h2>
          <nav className="flex gap-3 text-[13px]" aria-label="Filter runs">
            <Link href={base} className={view !== "failed" ? "font-semibold" : "text-sand-500 hover:underline"} aria-current={view !== "failed" ? "page" : undefined}>
              All
            </Link>
            <Link href={`${base}?view=failed`} className={view === "failed" ? "font-semibold" : "text-sand-500 hover:underline"} aria-current={view === "failed" ? "page" : undefined}>
              Failed
            </Link>
          </nav>
        </div>
        {shownRuns.length === 0 ? (
          <Card>
            <EmptyState icon={<Workflow />} title={view === "failed" ? "Nothing has failed" : "Nothing has run yet"} description="Switch an automation on. Each time it runs, you'll see who it ran for and what every step did." />
          </Card>
        ) : (
          <AutomationRuns slug={slug} runs={shownRuns} showName />
        )}
      </section>
    </>
  );
}
