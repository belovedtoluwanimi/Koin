import { ArrowRight, Cake, CalendarClock, CheckCircle2, Heart, MessageCircle } from "lucide-react";
import Link from "next/link";
import { Timeline } from "@/components/app/timeline";
import { TrendBars } from "@/components/app/trend-bars";
import { Avatar, Card, CardHeader, EmptyState } from "@/components/ui/primitives";
import { label } from "@/lib/constants";
import { formatMoney } from "@/lib/money";
import { cn, daysFromNow, formatDate, greeting, plural, relative } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { runInTenant } from "@/server/db";
import { people } from "@/server/db/schema";
import { listActivities } from "@/server/services/activity";
import { getAttentionView, type AttentionItem } from "@/server/services/attention";
import { AttentionActions, BringBackButton } from "@/components/app/attention-controls";
import { PushCard } from "@/components/app/push";
import { vapidKeys } from "@/server/services/push";
import { careStats } from "@/server/services/care";
import { celebrationsThisWeek } from "@/server/services/celebrations";
import { discipleshipOverview } from "@/server/services/discipleship";
import { followUpStats, listTasks } from "@/server/services/followup";
import { prayerStats } from "@/server/services/prayer";
import { dashboardKpis, type DashboardKpis } from "@/server/services/reports";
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

  const [kpis, celebrations] = await Promise.all([dashboardKpis(ctx), ctx.can("people.view") ? celebrationsThisWeek(ctx) : null]);
  const [{ items: attention, setAside }, fu, prayer, care, disc, tasks, recent] = await Promise.all([
    getAttentionView(ctx),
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
    ctx.can("people.view") && { label: "People may need attention", value: peopleAttention, href: `${base}/people/absent` },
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

      <PushCard slug={ctx.org.slug} publicKey={vapidKeys()?.publicKey ?? null} />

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

      <ChurchGlance base={base} kpis={kpis} celebrations={celebrations?.length ?? null} />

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
                <li key={a.key} className="flex flex-col gap-1 rounded-lg border border-sand-200 bg-surface shadow-card transition-all hover:border-sand-300 hover:shadow-pop sm:flex-row sm:items-center">
                  <Link
                    href={`${base}${a.href}`}
                    className="group flex min-w-0 flex-1 items-center gap-4 p-4 sm:p-5"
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
                  <div className="px-3 pb-3 sm:py-3 sm:pl-0">
                    <AttentionActions slug={org} itemKey={a.key} title={a.title} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {setAside.length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-sand-500 hover:text-ink">
                {setAside.length} set aside
              </summary>
              <ul className="mt-2 flex flex-col divide-y divide-sand-100 rounded-lg border border-sand-200 bg-surface">
                {setAside.map((a) => (
                  <li key={a.key} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{a.title}</span>
                      <span className="block text-[12px] text-sand-500">
                        {a.mode === "snoozed" && a.until ? `Snoozed until ${formatDate(a.until)}` : "Handled. Comes back if something new turns up."}
                      </span>
                    </span>
                    <BringBackButton slug={org} itemKey={a.key} title={a.title} />
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        <div className="flex flex-col gap-6">
          {celebrations && (
            <Card id="celebrations" className="scroll-mt-20">
              <CardHeader title="Celebrations this week" description={celebrations.length ? "Send a one-tap WhatsApp greeting." : undefined} />
              {celebrations.length === 0 ? (
                <p className="px-5 pb-5 text-sm text-sand-500">No birthdays or anniversaries in the next seven days.</p>
              ) : (
                <ul className="divide-y divide-sand-100 pb-2">
                  {celebrations.slice(0, 8).map((c) => (
                    <li key={`${c.personId}-${c.kind}`} className="flex items-center gap-3 px-5 py-2.5">
                      <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", c.kind === "birthday" ? "bg-emerald-50 text-emerald-700" : "bg-danger-soft text-danger")}>
                        {c.kind === "birthday" ? <Cake className="size-4" /> : <Heart className="size-4" />}
                      </span>
                      <Link href={`${base}/people/${c.personId}`} className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium hover:underline">{c.name}</span>
                        <span className={cn("block truncate text-xs", c.isToday ? "font-medium text-emerald-700" : "text-sand-500")}>
                          {c.isToday ? "Today" : formatDate(c.date, { short: true })} ·{" "}
                          {c.kind === "birthday" ? (c.years ? `turns ${c.years}` : "birthday") : c.years ? `${c.years} years married` : "wedding anniversary"}
                        </span>
                      </Link>
                      {c.whatsapp && (
                        <a
                          href={c.whatsapp}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Send ${c.name} a WhatsApp greeting`}
                          className="grid size-10 shrink-0 place-items-center rounded-md text-emerald-700 hover:bg-emerald-50"
                        >
                          <MessageCircle className="size-[18px]" />
                        </a>
                      )}
                    </li>
                  ))}
                  {celebrations.length > 8 && (
                    <li className="px-5 py-2.5 text-xs text-sand-500">
                      And {celebrations.length - 8} more this week — see{" "}
                      <Link href={`${base}/people`} className="font-medium text-emerald-700 hover:underline">
                        People
                      </Link>
                      .
                    </li>
                  )}
                </ul>
              )}
            </Card>
          )}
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

function Kpi({
  href,
  label,
  value,
  hint,
  className,
  children,
}: {
  href: string;
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <Link href={href} className={cn("group flex flex-col rounded-lg border border-sand-200 bg-surface p-4 shadow-card transition-shadow hover:shadow-pop sm:p-5", className)}>
      <span className="text-[13px] text-sand-600 group-hover:text-ink">{label}</span>
      <span className="mt-1.5 text-[26px] font-semibold leading-none tracking-tight tabular">{value}</span>
      {hint && <span className="mt-1.5 text-xs text-sand-500">{hint}</span>}
      {children}
    </Link>
  );
}

/** KPI cards for the workspace home. Each card only appears when the viewer can open that module. */
function ChurchGlance({ base, kpis, celebrations }: { base: string; kpis: DashboardKpis; celebrations: number | null }) {
  const a = kpis.attendance;
  const funnelTop = kpis.funnel?.[0]?.reached ?? 0;
  const cards = [
    kpis.firstTimers && (
      <Kpi
        key="ft"
        href={`${base}/follow-up`}
        label="First-timers this month"
        value={kpis.firstTimers.thisMonth.toLocaleString()}
        hint={kpis.firstTimers.returnRate === null ? "Return rate shows after 4 weeks" : `${kpis.firstTimers.returnRate}% came back within 4 weeks`}
      />
    ),
    kpis.newPeople !== undefined && <Kpi key="np" href={`${base}/people`} label="New people this month" value={kpis.newPeople.toLocaleString()} hint="Added to the directory" />,
    kpis.groupConnection && (
      <Kpi
        key="gc"
        href={`${base}/groups`}
        label="Connected in a group"
        value={kpis.groupConnection.percent === null ? "—" : `${kpis.groupConnection.percent}%`}
        hint={`${kpis.groupConnection.connected.toLocaleString()} of ${kpis.groupConnection.active.toLocaleString()} members & regulars`}
      />
    ),
    kpis.care && <Kpi key="care" href={`${base}/care`} label="Open care cases" value={kpis.care.open.toLocaleString()} hint={kpis.care.urgent ? `${kpis.care.urgent} urgent` : "None urgent"} />,
    kpis.prayer && (
      <Kpi key="prayer" href={`${base}/prayer`} label="Prayer requests this month" value={kpis.prayer.newThisMonth.toLocaleString()} hint={`${kpis.prayer.answeredThisMonth} answered`} />
    ),
    celebrations !== null && <Kpi key="cel" href="#celebrations" label="Celebrations this week" value={celebrations.toLocaleString()} hint="Birthdays & anniversaries" />,
    kpis.giving && (
      <Kpi
        key="giving"
        href={`${base}/giving`}
        label="Giving this month"
        value={kpis.giving[0] ? formatMoney(kpis.giving[0].total, kpis.giving[0].currency, { compact: true }) : formatMoney(0)}
        hint={
          kpis.giving.length > 1
            ? `+ ${kpis.giving
                .slice(1)
                .map((g) => formatMoney(g.total, g.currency, { compact: true }))
                .join(", ")}`
            : `Since ${formatDate(kpis.monthStart, { short: true })}`
        }
      />
    ),
  ].filter(Boolean);
  if (!a && !kpis.funnel && cards.length === 0) return null;
  return (
    <section aria-labelledby="glance" className="mb-8">
      <h2 id="glance" className="mb-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-sand-500">
        Church at a glance
      </h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {a && (
          <Kpi href={`${base}/attendance`} label="Sunday attendance" value={a.lastWeek.toLocaleString()} hint={`Last Sunday · 13-week average ${a.average.toLocaleString()}`} className="col-span-2">
            <TrendBars
              className="mt-3"
              height={64}
              showValues={false}
              label="Sunday attendance, last 13 weeks"
              data={a.weeks.map((w) => ({ key: w.date, label: formatDate(w.date, { short: true }).replace(/ \d{4}$/, ""), value: w.total }))}
            />
          </Kpi>
        )}
        {kpis.funnel && kpis.funnel.length > 0 && (
          <Link href={`${base}/follow-up`} className="group col-span-2 rounded-lg border border-sand-200 bg-surface p-4 shadow-card transition-shadow hover:shadow-pop sm:p-5">
            <span className="text-[13px] text-sand-600 group-hover:text-ink">Visitor → member journey (last 12 months)</span>
            <ol className="mt-3 flex flex-col gap-1.5">
              {kpis.funnel.map((s) => (
                <li key={s.position} className="flex items-center gap-2 text-xs">
                  <span className="w-28 shrink-0 truncate text-sand-600">{s.name}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-sand-100">
                    <span className="block h-full rounded-full bg-emerald-500/75" style={{ width: `${funnelTop ? Math.max((s.reached / funnelTop) * 100, s.reached ? 2 : 0) : 0}%` }} />
                  </span>
                  <span className="w-8 shrink-0 text-right tabular text-sand-700">{s.reached}</span>
                </li>
              ))}
            </ol>
          </Link>
        )}
        {cards}
      </div>
    </section>
  );
}
