import { ArrowRight, CalendarClock, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { Timeline } from "@/components/app/timeline";
import { Avatar, Card, CardHeader, EmptyState } from "@/components/ui/primitives";
import { label } from "@/lib/constants";
import { cn, daysFromNow, greeting, plural, relative } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { runInTenant } from "@/server/db";
import { people } from "@/server/db/schema";
import { listActivities } from "@/server/services/activity";
import { getAttention, type AttentionItem } from "@/server/services/attention";
import { careStats } from "@/server/services/care";
import { discipleshipOverview } from "@/server/services/discipleship";
import { followUpStats, listTasks } from "@/server/services/followup";
import { prayerStats } from "@/server/services/prayer";
import { inArray } from "drizzle-orm";

export const metadata = { title: "Overview" };

const toneStyle: Record<AttentionItem["tone"], string> = {
  urgent: "bg-danger",
  soon: "bg-warning",
  gentle: "bg-sage-400",
};

export default async function OverviewPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  const base = `/w/${org}`;
  const weekAgo = daysFromNow(-7);

  const [attention, fu, prayer, care, disc, tasks, recent] = await Promise.all([
    getAttention(ctx),
    ctx.can("followup.view") ? followUpStats(ctx, weekAgo) : null,
    prayerStats(ctx, weekAgo),
    careStats(ctx),
    ctx.can("discipleship.view") ? discipleshipOverview(ctx) : null,
    ctx.can("followup.view") ? listTasks(ctx, "mine", 6) : [],
    listActivities(ctx, { permissions: ctx.permissions, limit: 8 }),
  ]);
  const names = recent.length
    ? await runInTenant(ctx.orgId, ctx.userId, (tx) =>
        tx
          .select({ id: people.id, firstName: people.firstName, lastName: people.lastName })
          .from(people)
          .where(inArray(people.id, recent.map((r) => r.personId).filter(Boolean) as string[])),
      )
    : [];
  const nameOf = (id: string | null) => {
    const p = names.find((n) => n.id === id);
    return p ? `${p.firstName} ${p.lastName}`.trim() : undefined;
  };

  const peopleAttention = attention
    .filter((a) => ["people.absent", "groups.drifting", "followup.uncontacted"].includes(a.key))
    .reduce((s, a) => s + a.count, 0);
  const firstName = ctx.user.name.split(" ").filter((w) => !/^(pastor|rev\.?|dr\.?|pst\.?)$/i.test(w))[0] ?? ctx.user.name;
  const title = /^pastor\b/i.test(ctx.user.name) ? `Pastor ${firstName}` : firstName;

  const week = [
    fu && { label: "New visitors", value: fu.visitors, href: `${base}/follow-up` },
    fu && { label: "Follow-ups completed", value: fu.completed, href: `${base}/follow-up?view=tasks` },
    ctx.can("people.view") && { label: "People may need attention", value: peopleAttention, href: `${base}/people?view=attention` },
    { label: "Prayer requests", value: prayer.recent, href: `${base}/prayer` },
    care && { label: "Open care cases", value: care.open, href: `${base}/care` },
    disc && { label: "Falling behind in discipleship", value: disc.behindCount, href: `${base}/discipleship` },
  ].filter(Boolean) as { label: string; value: number; href: string }[];

  return (
    <div className="animate-rise">
      <header className="mb-8">
        <p className="text-[13px] font-medium text-sand-500">{ctx.org.name}</p>
        <h1 className="mt-1 text-[28px] font-semibold tracking-tight sm:text-[32px]">
          {greeting(ctx.org.timezone)}, {title}.
        </h1>
        <p className="mt-1.5 text-[15px] text-sand-600">
          {attention.length ? "Here is what needs your attention today." : "Everything is in hand today. Thank you for caring well."}
        </p>
      </header>

      <section aria-labelledby="week" className="mb-8">
        <h2 id="week" className="mb-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-sand-500">
          This week
        </h2>
        <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-sand-200 bg-surface shadow-card sm:grid-cols-3 xl:grid-cols-6">
          {week.map((s) => (
            <Link
              key={s.label}
              href={s.href}
              className="group border-sand-200 p-4 transition-colors hover:bg-sand-50 [&:not(:last-child)]:border-r max-sm:[&:nth-child(2n)]:border-r-0 max-sm:[&:nth-child(n+3)]:border-t sm:max-xl:[&:nth-child(3n)]:border-r-0 sm:max-xl:[&:nth-child(n+4)]:border-t sm:p-5"
            >
              <div className="tabular text-[26px] font-semibold leading-none tracking-tight">{s.value.toLocaleString()}</div>
              <div className="mt-2 text-[13px] leading-snug text-sand-600 group-hover:text-ink">{s.label}</div>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section aria-labelledby="attention">
          <h2 id="attention" className="mb-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-sand-500">
            Attention needed
          </h2>
          {attention.length === 0 ? (
            <Card>
              <EmptyState icon={<CheckCircle2 />} title="You're all caught up" description="No one is waiting on a follow-up, care step or prayer assignment right now." />
            </Card>
          ) : (
            <ul className="flex flex-col gap-3">
              {attention.map((a) => (
                <li key={a.key}>
                  <Link
                    href={`${base}${a.href}`}
                    className="group flex items-center gap-4 rounded-lg border border-sand-200 bg-surface p-4 shadow-card transition-all hover:border-sand-300 hover:shadow-pop sm:p-5"
                  >
                    <span className={cn("h-10 w-1 shrink-0 rounded-full", toneStyle[a.tone])} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold text-ink">{a.title}</p>
                      <p className="mt-0.5 text-[13px] text-sand-600">{a.detail}</p>
                      {a.people.length > 0 && (
                        <div className="mt-3 flex items-center gap-2">
                          <div className="flex -space-x-2">
                            {a.people.map((p) => (
                              <Avatar key={p.id} name={p.name} size="xs" className="ring-2 ring-surface" />
                            ))}
                          </div>
                          <span className="truncate text-xs text-sand-500">
                            {a.people.slice(0, 2).map((p) => p.name).join(", ")}
                            {a.count > 2 && ` and ${plural(a.count - 2, "other")}`}
                          </span>
                        </div>
                      )}
                    </div>
                    <ArrowRight className="size-4 shrink-0 text-sand-400 transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="flex flex-col gap-6">
          {ctx.can("followup.view") && (
            <Card>
              <CardHeader
                title="Your follow-ups"
                description={tasks.length ? `${plural(tasks.length, "person", "people")} waiting on you` : undefined}
                action={
                  <Link href={`${base}/follow-up?view=tasks`} className="text-[13px] font-medium text-emerald-700 hover:underline">
                    All tasks
                  </Link>
                }
              />
              {tasks.length === 0 ? (
                <p className="px-5 pb-5 text-sm text-sand-500">Nothing assigned to you. Your next connection starts here.</p>
              ) : (
                <ul className="divide-y divide-sand-100 pb-2">
                  {tasks.map((t) => {
                    const overdue = new Date(t.dueAt) < new Date();
                    return (
                      <li key={t.id}>
                        <Link href={`${base}/people/${t.personId}`} className="flex items-center gap-3 px-5 py-3 hover:bg-sand-50">
                          <Avatar name={`${t.firstName} ${t.lastName}`} size="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{`${t.firstName} ${t.lastName}`.trim()}</p>
                            <p className="truncate text-xs text-sand-500">
                              {t.title} · {label(t.method)}
                            </p>
                          </div>
                          <span className={cn("flex items-center gap-1 text-xs", overdue ? "font-medium text-danger" : "text-sand-500")}>
                            <CalendarClock className="size-3.5" />
                            {overdue ? "Overdue" : relative(t.dueAt)}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          )}
          <Card>
            <CardHeader title="Recent activity" />
            <div className="px-5 pb-5">
              {recent.length === 0 ? (
                <p className="text-sm text-sand-500">Activity across your church will appear here.</p>
              ) : (
                <Timeline
                  showPerson
                  items={recent.map((r) => ({ ...r, personName: nameOf(r.personId) }))}
                  hrefFor={(a) => (a.personId && ctx.can("people.view") ? `${base}/people/${a.personId}` : null)}
                />
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
