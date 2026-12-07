import { ChevronLeft, MessageCircle, Phone, PhoneCall, SkipForward } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { CallOutcomeForm } from "@/components/followup/call-outcome";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { label, outcomeOf } from "@/lib/constants";
import { toWhatsAppNumber } from "@/lib/phone";
import { cn, formatDate, plural, relative } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { callQueue } from "@/server/services/followup";

export const metadata = { title: "Call list" };

export default async function CallListPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ i?: string }> }) {
  const { org } = await params;
  const sp = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("followup.view") || !ctx.can("followup.complete")) return <AccessDenied what="the call list" />;
  const base = `/w/${org}/follow-up`;
  const queue = await callQueue(ctx);
  const at = Math.min(Math.max(0, Number(sp.i) || 0), Math.max(0, queue.length - 1));
  const current = queue[at];
  const rest = queue.filter((_, n) => n !== at);

  return (
    <div className="animate-rise">
      <Link href={base} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> Follow-Up
      </Link>
      <PageHeader
        title="Call list"
        description={queue.length ? `${plural(queue.length, "person", "people")} to reach today, one at a time.` : "Everyone due today has been reached."}
      />

      {!current ? (
        <Card>
          <EmptyState
            icon={<PhoneCall />}
            title="Nothing left for today"
            description="Follow-ups assigned to you that are due today or overdue appear here. Thank you for reaching out."
            action={
              <Button variant="secondary" asChild>
                <Link href={`${base}?view=tasks&scope=mine`}>See all my tasks</Link>
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
          <Card className="p-5 sm:p-6" aria-label="Now calling">
            <Current org={org} task={current} country={ctx.org.country} timezone={ctx.org.timezone} />
            <div className="mt-5 flex items-center justify-between border-t border-sand-100 pt-4 text-[13px] text-sand-500">
              <span>
                {at + 1} of {queue.length}
              </span>
              {queue.length > 1 && (
                <Link href={`${base}/calls?i=${(at + 1) % queue.length}`} className="inline-flex items-center gap-1 font-medium hover:text-ink">
                  <SkipForward className="size-3.5" /> Skip for now
                </Link>
              )}
            </div>
          </Card>

          {rest.length > 0 && (
            <section aria-label="Up next">
              <h2 className="mb-2 text-[13px] font-semibold text-sand-700">Up next</h2>
              <ul className="flex flex-col gap-1.5">
                {rest.map((t) => {
                  const overdue = new Date(t.dueAt) < new Date();
                  return (
                    <li key={t.id}>
                      <Link
                        href={`${base}/calls?i=${queue.indexOf(t)}`}
                        className="flex items-center gap-2.5 rounded-md border border-sand-200 bg-surface px-3 py-2 shadow-card hover:shadow-pop"
                      >
                        <Avatar name={`${t.firstName} ${t.lastName}`} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{`${t.firstName} ${t.lastName}`.trim()}</span>
                          <span className={cn("block truncate text-xs", overdue ? "text-danger" : "text-sand-500")}>
                            {t.title} · {overdue ? `overdue ${relative(t.dueAt)}` : `due ${relative(t.dueAt)}`}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

type Entry = Awaited<ReturnType<typeof callQueue>>[number];

function Current({ org, task, country, timezone }: { org: string; task: Entry; country: string | null; timezone: string }) {
  const name = `${task.firstName} ${task.lastName}`.trim();
  const first = task.preferredName || task.firstName;
  const wa = toWhatsAppNumber(task.phone, country, timezone);
  const overdue = new Date(task.dueAt) < new Date();
  const script = task.script?.replaceAll("{{first_name}}", first);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={name} size="lg" />
          <div className="min-w-0">
            <h2 className="truncate text-xl font-semibold">
              <Link href={`/w/${org}/people/${task.personId}`} className="hover:underline">
                {name}
              </Link>
            </h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[13px] text-sand-500">
              <span>
                {task.title} · {label(task.method)}
              </span>
              {task.stageName && <Badge>{task.stageName}</Badge>}
              <span className={overdue ? "font-medium text-danger" : undefined}>{overdue ? `Overdue · ${relative(task.dueAt)}` : `Due ${relative(task.dueAt)}`}</span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {task.phone && (
            <Button asChild>
              <a href={`tel:${task.phone}`} aria-label={`Call ${name}`}>
                <Phone /> Call
              </a>
            </Button>
          )}
          {wa && (
            <Button variant="secondary" asChild>
              <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer">
                <MessageCircle /> WhatsApp
              </a>
            </Button>
          )}
        </div>
      </div>

      {task.phone ? (
        <p className="text-sm text-sand-600">
          {task.phone}
          {task.phoneFlaggedAt && <span className="ml-2 text-amber-800">Reported as a wrong number ({formatDate(task.phoneFlaggedAt)})</span>}
        </p>
      ) : (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">There&apos;s no phone number on their profile. Try another way, or ask the team for a number.</p>
      )}

      {script && (
        <section aria-label="Call script" className="rounded-lg bg-sand-50 px-4 py-3">
          <h3 className="mb-1 text-[13px] font-semibold text-sand-700">What to say</h3>
          <p className="whitespace-pre-line text-sm text-sand-700">{script}</p>
        </section>
      )}

      {task.history.length > 0 && (
        <section aria-label="Earlier follow-ups">
          <h3 className="mb-1.5 text-[13px] font-semibold text-sand-700">Earlier follow-ups</h3>
          <ul className="flex flex-col gap-1 text-[13px] text-sand-600">
            {task.history.map((h, n) => (
              <li key={n}>
                <span className="text-sand-500">{h.completedAt ? formatDate(h.completedAt) : ""}</span> · {h.title}
                {h.result && <> · <strong className="font-medium text-ink">{outcomeOf(h.result)?.label}</strong></>}
                {h.byName && <> · {h.byName}</>}
                {h.outcome && <span className="block pl-3 text-sand-500">“{h.outcome}”</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="border-t border-sand-100 pt-4">
        <CallOutcomeForm key={task.id} slug={org} taskId={task.id} personName={first} />
      </div>
    </div>
  );
}
