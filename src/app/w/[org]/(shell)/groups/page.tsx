import { CircleDot, MapPin } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { NewGroupButton } from "@/components/groups/group-forms";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { plural, relative } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { groupParticipation, listGroups } from "@/server/services/groups";
import { listAssignableTeam } from "@/server/services/people";

export const metadata = { title: "Groups" };

export default async function GroupsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.canAny("groups.view", "groups.manage")) return <AccessDenied what="groups" />;
  const [groups, stats, team] = await Promise.all([listGroups(ctx), groupParticipation(ctx), ctx.can("groups.create") ? listAssignableTeam(ctx) : []]);
  const manage = ctx.can("groups.manage");

  return (
    <div className="animate-rise">
      <PageHeader
        title="Groups"
        description={manage ? `${plural(stats?.groups ?? 0, "active group")} · ${plural(stats?.people ?? 0, "person", "people")} connected` : "The groups you lead."}
        actions={ctx.can("groups.create") ? <NewGroupButton slug={org} team={team} canChangeLeaders={manage} /> : null}
      />
      {groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CircleDot />}
            title={manage ? "No groups yet" : "You're not leading a group yet"}
            description={manage ? "Groups are where people move from attending to belonging." : "When an administrator makes you a group leader, your group will appear here."}
          />
        </Card>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {groups.map((g) => (
            <li key={g.id}>
              <Link href={`/w/${org}/groups/${g.id}`} className="flex h-full flex-col rounded-lg border border-sand-200 bg-surface p-5 shadow-card transition-shadow hover:shadow-pop">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <h2 className="text-[15px] font-semibold">{g.name}</h2>
                  {!g.isActive && <Badge>Inactive</Badge>}
                </div>
                <p className="text-[13px] text-sand-600">
                  {[g.meetingDay, g.meetingTime].filter(Boolean).join(" · ") || "Meeting time not set"}
                </p>
                {g.location && (
                  <p className="mt-1 flex items-center gap-1 text-[13px] text-sand-500">
                    <MapPin className="size-3.5" /> {g.location}
                  </p>
                )}
                <div className="mt-auto flex items-center justify-between pt-4 text-xs text-sand-500">
                  <span>
                    {plural(g.members, "member")} · {g.leaderName ?? "No leader"}
                  </span>
                  <span>{g.lastMet ? `Met ${relative(g.lastMet)}` : "No meetings yet"}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
