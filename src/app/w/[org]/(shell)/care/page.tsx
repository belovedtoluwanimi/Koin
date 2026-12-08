import { HeartHandshake, Plus } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { FilterTabs } from "@/components/app/filters";
import { StatusBadge } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { Avatar, Card, EmptyState, PageHeader, Stat } from "@/components/ui/primitives";
import { label } from "@/lib/constants";
import { cn, relative } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { careStats, listCases } from "@/server/services/care";
import { listAppointments } from "@/server/services/care-appointments";
import { formatInZone, todayIn } from "@/lib/dates";
import { CalendarClock } from "lucide-react";

export const metadata = { title: "Care" };

export default async function CarePage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ filter?: string }> }) {
  const { org } = await params;
  const { filter = "active" } = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.canAny("care.view", "care.view_all")) return <AccessDenied what="care" />;
  const base = `/w/${org}/care`;
  const showAppointments = filter === "appointments" || filter === "my-appointments";
  const [cases, stats, appointments] = await Promise.all([
    showAppointments ? [] : listCases(ctx, { status: filter === "resolved" ? "resolved" : filter === "all" ? "all" : "active", mine: filter === "mine" }),
    careStats(ctx),
    showAppointments ? listAppointments(ctx, { mine: filter === "my-appointments" }) : [],
  ]);
  const tz = ctx.org.timezone;
  const today = todayIn(tz);
  const days = new Map<string, typeof appointments>();
  for (const a of appointments) {
    const d = todayIn(tz, a.startsAt);
    days.set(d, [...(days.get(d) ?? []), a]);
  }

  return (
    <div className="animate-rise">
      <PageHeader
        title="Care"
        description={ctx.can("care.view_all") ? "Never lose track of someone who needs care." : "The people you're walking alongside."}
        actions={
          ctx.can("care.create") ? (
            <Button asChild>
              <Link href={`${base}/new`}>
                <Plus /> Open care case
              </Link>
            </Button>
          ) : null
        }
      />
      {stats && (
        <Card className="mb-6 grid grid-cols-2 gap-6 p-5 sm:grid-cols-4">
          <Stat label="Open cases" value={stats.open} />
          <Stat label="Urgent" value={stats.urgent} />
          <Stat label="Need action" value={stats.needsAction} />
          <Stat label="Avg. days to resolve" value={stats.avgResolutionDays ? stats.avgResolutionDays.toFixed(1) : "—"} />
        </Card>
      )}
      <div className="mb-4">
        <FilterTabs
          label="Filter cases"
          active={filter}
          items={[
            { key: "active", label: "Active", href: base },
            { key: "mine", label: "Assigned to me", href: `${base}?filter=mine` },
            { key: "appointments", label: "Appointments", href: `${base}?filter=appointments` },
            { key: "my-appointments", label: "My appointments", href: `${base}?filter=my-appointments` },
            { key: "resolved", label: "Resolved", href: `${base}?filter=resolved` },
            { key: "all", label: "All", href: `${base}?filter=all` },
          ]}
        />
      </div>
      {showAppointments ? (
        appointments.length === 0 ? (
          <Card>
            <EmptyState
              icon={<CalendarClock />}
              title="No appointments coming up"
              description="Book a counselling appointment from a care case. The counsellor is reminded the day before."
            />
          </Card>
        ) : (
          <div className="flex flex-col gap-6">
            {[...days.entries()].map(([day, list]) => (
              <section key={day} aria-label={day}>
                <h2 className={cn("mb-2 text-[13px] font-semibold", day < today ? "text-warning" : "text-sand-600")}>
                  {day === today ? "Today" : formatInZone(list[0]!.startsAt, tz, { weekday: "long", day: "numeric", month: "long" })}
                  {day < today && " · how did it go?"}
                </h2>
                <ul className="flex flex-col gap-2">
                  {list.map((a) => (
                    <li key={a.id}>
                      <Link
                        href={`${base}/${a.caseId}#appointment-${a.id}`}
                        className="flex flex-col gap-2 rounded-lg border border-sand-200 bg-surface p-4 shadow-card transition-shadow hover:shadow-pop sm:flex-row sm:items-center"
                      >
                        <span className="w-24 shrink-0 text-[15px] font-semibold tabular text-ink">{formatInZone(a.startsAt, tz, { hour: "numeric", minute: "2-digit" })}</span>
                        <span className="flex min-w-0 flex-1 items-center gap-3">
                          <Avatar name={`${a.firstName} ${a.lastName}`} size="sm" />
                          <span className="min-w-0">
                            <span className="block truncate text-[15px] font-medium">{`${a.preferredName || a.firstName} ${a.lastName}`.trim()}</span>
                            <span className="block truncate text-[13px] text-sand-600">
                              {a.title} · {a.mode === "phone" ? "Phone call" : a.mode === "video" ? "Video call" : "In person"}
                              {a.location && ` · ${a.location}`}
                            </span>
                          </span>
                        </span>
                        <span className="text-[13px] text-sand-500">{a.counsellorName ?? "No counsellor"}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )
      ) : cases.length === 0 ? (
        <Card>
          <EmptyState
            icon={<HeartHandshake />}
            title={filter === "resolved" ? "No resolved cases yet" : "No one is waiting on care right now"}
            description="When someone in your church is going through a difficult season, open a care case so the right people can walk with them."
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-2">
          {cases.map((c) => {
            const late = c.nextActionAt && new Date(c.nextActionAt) < new Date() && c.status !== "resolved";
            return (
              <li key={c.id}>
                <Link href={`${base}/${c.id}`} className="flex flex-col gap-3 rounded-lg border border-sand-200 bg-surface p-4 shadow-card transition-shadow hover:shadow-pop sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar name={`${c.firstName} ${c.lastName}`} />
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-medium">{`${c.firstName} ${c.lastName}`.trim()}</p>
                      <p className="truncate text-[13px] text-sand-600">
                        {c.title} · {label(c.category)}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    {c.nextAction && (
                      <span className={cn("text-[13px]", late ? "font-medium text-danger" : "text-sand-500")}>
                        {c.nextAction}
                        {c.nextActionAt && ` · ${relative(c.nextActionAt)}`}
                      </span>
                    )}
                    {c.priority !== "normal" && <StatusBadge value={c.priority} />}
                    <StatusBadge value={c.status} />
                    <span className="text-[13px] text-sand-500">{c.assigneeName ?? <span className="text-warning">Unassigned</span>}</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
