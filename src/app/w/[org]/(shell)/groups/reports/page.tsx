import { ChevronLeft, ChevronRight, ClipboardList } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { FilterTabs } from "@/components/app/filters";
import { ConfirmOfferingButton, NudgeButton } from "@/components/groups/report-actions";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader, type Tone } from "@/components/ui/primitives";
import { formatDayMonth } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { cn, plural } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { weeklyReportStatus, type ReportStatus } from "@/server/services/group-reports";
import { groupVisibility } from "@/server/services/groups";

export const metadata = { title: "Weekly reports" };

const STATUS: Record<ReportStatus, { label: string; tone: Tone }> = {
  reported: { label: "Reported", tone: "emerald" },
  did_not_meet: { label: "Didn't meet", tone: "neutral" },
  due: { label: "Not due yet", tone: "info" },
  late: { label: "Late", tone: "warning" },
  missing: { label: "Missing", tone: "danger" },
};

export default async function WeeklyReportsPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ w?: string; kind?: string }> }) {
  const { org } = await params;
  const sp = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!groupVisibility(ctx)) return <AccessDenied what="group reports" />;
  const base = `/w/${org}/groups/reports`;
  const weeksAgo = Math.max(0, Math.min(52, Number(sp.w) || 0));
  const kind = sp.kind === "all" ? undefined : sp.kind === "sunday_school" || sp.kind === "small_group" ? sp.kind : "house_fellowship";
  const data = await weeklyReportStatus(ctx, weeksAgo, kind);
  const href = (patch: { w?: number; kind?: string }) => {
    const q = new URLSearchParams();
    const w = patch.w ?? weeksAgo;
    const k = patch.kind ?? sp.kind;
    if (w) q.set("w", String(w));
    if (k) q.set("kind", k);
    return q.size ? `${base}?${q}` : base;
  };
  const seeGiving = ctx.can("giving.view") || ctx.can("giving.manage");
  const order: ReportStatus[] = ["missing", "late", "due", "did_not_meet", "reported"];
  const items = [...data.items].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.name.localeCompare(b.name));

  return (
    <div className="animate-rise">
      <Link href={`/w/${org}/groups`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> Groups
      </Link>
      <PageHeader
        title="Weekly reports"
        description={`${formatDayMonth(data.start)} – ${formatDayMonth(data.end)} · ${data.totals.reported} of ${plural(data.totals.groups, "group")} reported · ${plural(data.totals.present, "person", "people")} present · ${plural(data.totals.visitors, "visitor")}${seeGiving && data.totals.offeringMinor ? ` · ${formatMoney(data.totals.offeringMinor)} offering` : ""}`}
        actions={
          <div className="flex items-center gap-1">
            <Button asChild variant="secondary" size="icon">
              <Link href={href({ w: weeksAgo + 1 })} aria-label="Previous week">
                <ChevronLeft />
              </Link>
            </Button>
            {weeksAgo > 0 && (
              <>
                <Button asChild variant="secondary" size="icon">
                  <Link href={href({ w: weeksAgo - 1 })} aria-label="Next week">
                    <ChevronRight />
                  </Link>
                </Button>
                <Button asChild variant="ghost">
                  <Link href={href({ w: 0 })}>This week</Link>
                </Button>
              </>
            )}
          </div>
        }
      />

      <div className="mb-4">
        <FilterTabs
          label="Which groups"
          active={kind ?? "all"}
          items={[
            { key: "house_fellowship", label: "House fellowships", href: href({ kind: "house_fellowship" }) },
            { key: "sunday_school", label: "Sunday school", href: href({ kind: "sunday_school" }) },
            { key: "small_group", label: "Other groups", href: href({ kind: "small_group" }) },
            { key: "all", label: "All", href: href({ kind: "all" }) },
          ]}
        />
      </div>

      {items.length === 0 ? (
        <Card>
          <EmptyState icon={<ClipboardList />} title="No groups here yet" description="Active groups you lead or oversee appear here, with their weekly reports." />
        </Card>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((g) => {
            const r = g.report;
            const s = STATUS[g.status];
            return (
              <li key={g.id} className={cn("rounded-lg border bg-surface p-4 shadow-card", g.status === "missing" ? "border-danger/25" : "border-sand-200")} aria-label={g.name}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={s.tone} dot>
                        {s.label}
                      </Badge>
                      <Link href={`/w/${org}/groups/${g.id}`} className="truncate text-[15px] font-medium hover:underline">
                        {g.name}
                      </Link>
                    </div>
                    <p className="mt-1 text-[13px] text-sand-500">
                      {g.leaderName ?? <span className="text-warning">No leader</span>}
                      {" · "}
                      {g.meetingDay ? `Meets ${g.meetingDay}s${g.expected ? ` (${formatDayMonth(g.expected, false)})` : ""}` : "No meeting day set"}
                      {r && r.met && (
                        <>
                          {" · "}
                          {r.present} present · {plural(r.visitors.length, "visitor")}
                          {seeGiving && r.offeringMinor ? ` · ${formatMoney(r.offeringMinor)}${r.offeringConfirmedAt ? " (confirmed)" : " (to confirm)"}` : ""}
                        </>
                      )}
                    </p>
                    {r?.needsAttention && <p className="mt-1.5 rounded-md bg-amber-50 px-2.5 py-1.5 text-[13px] text-amber-900">Needs attention: {r.needsAttention}</p>}
                    {r && (r.testimonies || r.prayerPoints || r.notes) && (
                      <details className="mt-1.5 text-[13px] text-sand-600">
                        <summary className="cursor-pointer font-medium text-sand-700">Testimonies, prayer points and notes</summary>
                        <dl className="mt-1.5 flex flex-col gap-1.5">
                          {r.testimonies && (
                            <div>
                              <dt className="font-medium">Testimonies</dt>
                              <dd className="whitespace-pre-line">{r.testimonies}</dd>
                            </div>
                          )}
                          {r.prayerPoints && (
                            <div>
                              <dt className="font-medium">Prayer points</dt>
                              <dd className="whitespace-pre-line">{r.prayerPoints}</dd>
                            </div>
                          )}
                          {r.notes && (
                            <div>
                              <dt className="font-medium">Notes</dt>
                              <dd className="whitespace-pre-line">{r.notes}</dd>
                            </div>
                          )}
                        </dl>
                      </details>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                    {g.canReport && (
                      <Button asChild size="sm" variant={r ? "ghost" : "subtle"}>
                        <Link href={`/w/${org}/groups/${g.id}/report${r ? `?date=${r.meetingDate}` : g.expected ? `?date=${g.expected}` : ""}`}>{r ? "Open report" : "Send report"}</Link>
                      </Button>
                    )}
                    {g.canNudge && (g.status === "late" || g.status === "missing") && <NudgeButton slug={org} groupId={g.id} groupName={g.name} />}
                    {r?.offeringMinor && !r.offeringConfirmedAt && ctx.can("giving.manage") ? <ConfirmOfferingButton slug={org} reportId={r.id} /> : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
