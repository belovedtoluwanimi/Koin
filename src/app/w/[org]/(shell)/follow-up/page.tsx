import { CalendarClock, PhoneCall, Route, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { FilterTabs, SearchForm } from "@/components/app/filters";
import { AddVisitorButton } from "@/components/followup/add-visitor";
import { TaskActions } from "@/components/followup/task-actions";
import { Button } from "@/components/ui/button";
import { Avatar, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { TeamReport } from "@/components/followup/team-report";
import { label } from "@/lib/constants";
import { cn, daysFromNow, plural, relative } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { FollowUpTeamPanel } from "@/components/followup/team-panel";
import { followUpStats, followUpTeam, followUpWorkerReport, listJourney, listTasks, type TaskScope } from "@/server/services/followup";
import { listAssignableTeam } from "@/server/services/people";

export const metadata = { title: "Follow-Up" };

type SP = { view?: string; scope?: string; mine?: string; q?: string };

export default async function FollowUpPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<SP> }) {
  const { org } = await params;
  const sp = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("followup.view")) return <AccessDenied what="follow-up" />;
  const base = `/w/${org}/follow-up`;
  const leader = ctx.can("followup.assign");
  const view = sp.view === "tasks" ? "tasks" : sp.view === "team" && leader ? "team" : "journey";
  const scope = (["mine", "all", "overdue", "unassigned", "escalated"].includes(sp.scope ?? "") ? sp.scope : "mine") as TaskScope;
  const mine = sp.mine === "1";

  const [teamPanel, stats, team, journey, tasks, report] = await Promise.all([
    leader && view !== "team" ? followUpTeam(ctx) : null,
    followUpStats(ctx, daysFromNow(-7)),
    listAssignableTeam(ctx),
    view === "journey" ? listJourney(ctx, { mine, q: sp.q }) : null,
    view === "tasks" ? listTasks(ctx, scope, 100) : null,
    view === "team" ? followUpWorkerReport(ctx, daysFromNow(-30)) : null,
  ]);
  const personHref = (id: string) => (ctx.can("people.view") ? `/w/${org}/people/${id}` : null);

  return (
    <div className="animate-rise">
      <PageHeader
        title="Follow-Up"
        description={
          stats.overdue
            ? `${plural(stats.visitors, "new visitor")} this week · ${plural(stats.overdue, "follow-up")} overdue`
            : `${plural(stats.visitors, "new visitor")} this week · every follow-up is on time`
        }
        actions={
          <>
            {ctx.can("followup.complete") && (
              <Button variant="secondary" asChild>
                <Link href={`${base}/calls`}>
                  <PhoneCall /> Call list
                </Link>
              </Button>
            )}
            {ctx.can("followup.create") && <AddVisitorButton slug={org} team={team} canAssign={leader} />}
          </>
        }
      />

      {teamPanel && <FollowUpTeamPanel slug={org} {...teamPanel} />}

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs
          label="Follow-up view"
          active={view === "tasks" ? `t-${scope}` : view === "team" ? "team" : mine ? "mine" : "journey"}
          items={[
            { key: "journey", label: "Journey", href: base },
            { key: "mine", label: "My visitors", href: `${base}?mine=1` },
            { key: "t-mine", label: "My tasks", href: `${base}?view=tasks&scope=mine` },
            { key: "t-overdue", label: "Overdue", href: `${base}?view=tasks&scope=overdue`, count: stats.overdue },
            { key: "t-all", label: "All tasks", href: `${base}?view=tasks&scope=all` },
            ...(leader
              ? [
                  { key: "t-unassigned", label: "Unassigned", href: `${base}?view=tasks&scope=unassigned` },
                  { key: "t-escalated", label: "Escalated", href: `${base}?view=tasks&scope=escalated` },
                  { key: "team", label: "Team", href: `${base}?view=team` },
                ]
              : []),
          ]}
        />
        {view === "journey" && <SearchForm defaultValue={sp.q} placeholder="Find a visitor" hidden={{ mine: mine ? "1" : undefined }} />}
      </div>

      {journey &&
        (journey.items.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Sparkles />}
              title="Your next connection starts here"
              description={sp.q ? "No visitors match that name." : "When someone visits — through a connect card, QR code or your team — they'll appear on this journey."}
            />
          </Card>
        ) : (
          <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
            <div className="flex w-max gap-3">
              {journey.stages.map((stage) => {
                const items = journey.items.filter((i) => i.stageId === stage.id);
                return (
                  <section key={stage.id} aria-label={stage.name} className="flex w-[272px] shrink-0 flex-col rounded-lg bg-sand-100/70 p-2">
                    <header className="flex items-center justify-between px-2 pt-1 pb-2.5">
                      <h2 className="text-[13px] font-semibold text-sand-700">{stage.name}</h2>
                      <span className="text-xs text-sand-500 tabular">{items.length}</span>
                    </header>
                    <ul className="flex max-h-[62vh] flex-col gap-2 overflow-y-auto">
                      {items.map((i) => {
                        const overdue = i.nextDue && new Date(i.nextDue) < new Date();
                        const href = personHref(i.personId);
                        const inner = (
                          <>
                            <div className="flex items-center gap-2.5">
                              <Avatar name={`${i.firstName} ${i.lastName}`} size="sm" />
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{`${i.firstName} ${i.lastName}`.trim()}</p>
                                <p className="truncate text-xs text-sand-500">
                                  Visited {relative(i.visitDate)} · {label(i.source)}
                                </p>
                              </div>
                            </div>
                            <div className="mt-2.5 flex items-center justify-between text-xs">
                              <span className="truncate text-sand-500">{i.assigneeName ?? <span className="text-warning">Unassigned</span>}</span>
                              {i.nextDue && (
                                <span className={cn("flex shrink-0 items-center gap-1", overdue ? "font-medium text-danger" : "text-sand-500")}>
                                  <CalendarClock className="size-3" />
                                  {overdue ? "Overdue" : relative(i.nextDue)}
                                </span>
                              )}
                            </div>
                          </>
                        );
                        return (
                          <li key={i.id}>
                            {href ? (
                              <Link href={href} className="block rounded-md border border-sand-200 bg-surface p-3 shadow-card transition-shadow hover:shadow-pop">
                                {inner}
                              </Link>
                            ) : (
                              <div className="rounded-md border border-sand-200 bg-surface p-3 shadow-card">{inner}</div>
                            )}
                          </li>
                        );
                      })}
                      {items.length === 0 && <li className="px-2 py-6 text-center text-xs text-sand-400">No one here right now</li>}
                    </ul>
                  </section>
                );
              })}
            </div>
          </div>
        ))}

      {report &&
        (report.length === 0 ? (
          <Card>
            <EmptyState icon={<Users />} title="No follow-ups assigned yet" description="When the team has follow-ups, each person's workload and results appear here." />
          </Card>
        ) : (
          <TeamReport rows={report} />
        ))}

      {tasks &&
        (tasks.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Route />}
              title={scope === "overdue" ? "Nothing overdue" : scope === "escalated" ? "Nothing escalated" : "No follow-ups waiting"}
              description={scope === "mine" ? "Nothing is assigned to you right now. Your next connection starts here." : "Every follow-up in this view is complete."}
            />
          </Card>
        ) : (
          <ul className="flex flex-col gap-2">
            {tasks.map((t) => {
              const overdue = new Date(t.dueAt) < new Date();
              const name = `${t.firstName} ${t.lastName}`.trim();
              const href = personHref(t.personId);
              return (
                <li key={t.id} className={cn("rounded-lg border bg-surface p-4 shadow-card", overdue ? "border-danger/25" : "border-sand-200")}>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar name={name} />
                      <div className="min-w-0">
                        {href ? (
                          <Link href={href} className="block truncate text-[15px] font-medium hover:underline">
                            {name}
                          </Link>
                        ) : (
                          <p className="truncate text-[15px] font-medium">{name}</p>
                        )}
                        <p className="truncate text-[13px] text-sand-500">
                          {t.title} · {label(t.method)} · {t.assigneeName ?? "Unassigned"}
                          {t.phone && <> · {t.phone}</>}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 sm:justify-end">
                      <span className={cn("flex items-center gap-1 text-[13px]", overdue ? "font-semibold text-danger" : "text-sand-500")}>
                        <CalendarClock className="size-3.5" />
                        {overdue ? `Overdue · ${relative(t.dueAt)}` : `Due ${relative(t.dueAt)}`}
                      </span>
                      <TaskActions
                        slug={org}
                        task={t}
                        personName={t.firstName}
                        team={team}
                        canComplete={ctx.can("followup.complete") && (t.assignedToId === ctx.userId || ctx.can("followup.assign"))}
                        canEdit={ctx.can("followup.edit")}
                        canAssign={ctx.can("followup.assign")}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ))}
    </div>
  );
}
