import { Flame } from "lucide-react";
import { FilterTabs } from "@/components/app/filters";
import { NewPrayerButton } from "@/components/prayer/new-prayer";
import { PrayerCard } from "@/components/prayer/prayer-card";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { daysFromNow } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { listAssignableTeam } from "@/server/services/people";
import { getPrayer, listPrayer, prayerStats, type PrayerFilter } from "@/server/services/prayer";

export const metadata = { title: "Prayer" };

const EMPTY: Record<PrayerFilter, [string, string]> = {
  open: ["Your prayer inbox is clear.", "No new requests need attention right now."],
  new: ["Nothing waiting for assignment", "Every request has someone carrying it."],
  mine: ["Nothing assigned to you", "When a request is assigned to you, it'll appear here."],
  answered: ["No answered prayers recorded yet", "When God answers, mark the request answered and share the testimony."],
  all: ["No prayer requests yet", "Share your church's prayer link so people can ask for prayer."],
};

export default async function PrayerPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ filter?: string; focus?: string }> }) {
  const { org } = await params;
  const sp = await searchParams;
  const ctx = await requireOrgPage(org);
  const filter = (["open", "mine", "new", "answered", "all"].includes(sp.filter ?? "") ? sp.filter : sp.focus ? "all" : "open") as PrayerFilter;
  const base = `/w/${org}/prayer`;
  const [listed, focused, stats, team] = await Promise.all([
    listPrayer(ctx, filter),
    // A link to one request (notification, search, profile) shows it first, however old it is.
    sp.focus ? getPrayer(ctx, sp.focus).catch(() => null) : null,
    prayerStats(ctx, daysFromNow(-30)),
    ctx.can("prayer.assign") ? listAssignableTeam(ctx) : [],
  ]);
  const rows = focused ? [focused, ...listed.filter((r) => r.id !== focused.id)] : listed;
  const isTeam = ctx.canAny("prayer.view", "prayer.manage");

  return (
    <div className="animate-rise">
      <PageHeader
        title="Prayer"
        description={
          isTeam
            ? `${stats.active} active ${stats.active === 1 ? "request" : "requests"} · ${stats.answered} answered prayers`
            : "Requests your church has shared with the whole community."
        }
        actions={ctx.can("prayer.create") ? <NewPrayerButton slug={org} canPickPerson={ctx.can("people.view")} /> : null}
      />
      <div className="mb-5">
        <FilterTabs
          label="Filter prayer requests"
          active={filter}
          items={[
            { key: "open", label: "Open", href: base },
            { key: "mine", label: "Assigned to me", href: `${base}?filter=mine` },
            ...(ctx.canAny("prayer.assign", "prayer.manage") ? [{ key: "new", label: "Awaiting assignment", href: `${base}?filter=new`, count: stats.awaitingAssignment }] : []),
            { key: "answered", label: "Answered prayers", href: `${base}?filter=answered` },
            { key: "all", label: "All", href: `${base}?filter=all` },
          ]}
        />
      </div>
      {rows.length === 0 ? (
        <Card>
          <EmptyState icon={<Flame />} title={EMPTY[filter][0]} description={EMPTY[filter][1]} />
        </Card>
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {rows.map((r) => (
            <PrayerCard
              key={r.id}
              slug={org}
              r={r}
              team={team}
              canAssign={ctx.can("prayer.assign")}
              canManage={ctx.can("prayer.manage")}
              focused={sp.focus === r.id}
              profileHref={r.personId && ctx.can("people.view") ? `/w/${org}/people/${r.personId}` : null}
            />
          ))}
        </div>
      )}
    </div>
  );
}
