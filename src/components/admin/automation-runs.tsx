import Link from "next/link";
import { Badge, type Tone } from "@/components/ui/primitives";
import { stepLabel } from "@/lib/automations";
import { relative } from "@/lib/utils";
import type { AutomationRunStep } from "@/server/db/schema";
import { RetryRunButton } from "./automation-controls";

type Run = {
  id: string;
  status: string;
  log: AutomationRunStep[];
  createdAt: Date;
  personId: string | null;
  firstName: string | null;
  lastName: string | null;
  automationId?: string;
  automationName?: string;
};

const TONE: Record<string, Tone> = { ok: "emerald", failed: "danger", skipped: "neutral", scheduled: "info", running: "info" };
const WORD: Record<string, string> = { ok: "Worked", failed: "Failed", skipped: "Skipped", scheduled: "Waiting", running: "Running" };

/** Run history: who it ran for, and what each step did. */
export function AutomationRuns({ slug, runs, showName }: { slug: string; runs: Run[]; showName?: boolean }) {
  return (
    <ul className="flex flex-col gap-2">
      {runs.map((r) => {
        const who = r.personId ? `${r.firstName ?? ""} ${r.lastName ?? ""}`.trim() || "Someone" : "Someone";
        return (
          <li key={r.id} className="rounded-lg border border-sand-200 bg-surface p-3 shadow-card" data-testid="automation-run">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm">
                <Badge tone={TONE[r.status] ?? "neutral"}>{WORD[r.status] ?? r.status}</Badge>{" "}
                {showName && r.automationId && (
                  <>
                    <Link href={`/w/${slug}/admin/automations/${r.automationId}`} className="font-medium hover:underline">
                      {r.automationName}
                    </Link>{" "}
                    for{" "}
                  </>
                )}
                {r.personId ? (
                  <Link href={`/w/${slug}/people/${r.personId}`} className="font-medium hover:underline">
                    {who}
                  </Link>
                ) : (
                  who
                )}{" "}
                <span className="text-sand-500">· {relative(r.createdAt)}</span>
              </p>
              {r.status === "failed" && <RetryRunButton slug={slug} runId={r.id} />}
            </div>
            {r.log.length > 0 && (
              <ol className="mt-2 flex flex-col gap-1 text-[13px] text-sand-600">
                {r.log.map((s, i) => (
                  <li key={i} className="flex gap-2">
                    <span className={s.status === "failed" ? "text-danger" : s.status === "ok" ? "text-emerald-700" : "text-sand-500"}>{WORD[s.status] ?? s.status}</span>
                    <span>
                      {s.index + 1}. {stepLabel(s.type)}
                      {s.detail && <span className="text-sand-500"> — {s.detail}</span>}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </li>
        );
      })}
    </ul>
  );
}
