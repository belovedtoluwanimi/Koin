import { BookOpen, CircleDot, Home, MapPin, UsersRound } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { NewGroupButton } from "@/components/groups/group-forms";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { GROUP_KIND_INFO } from "@/lib/constants";
import { plural, relative } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { GROUP_KINDS, groupParticipation, kindOptions, listGroups, overseenKinds, unplacedCounts } from "@/server/services/groups";
import { listAssignableTeam } from "@/server/services/people";

export const metadata = { title: "Groups" };

const ICON = { sunday_school: BookOpen, house_fellowship: Home, small_group: UsersRound } as const;
const OVERSEER_KEY = { sunday_school: "sunday_school_superintendent", house_fellowship: "house_fellowship_coordinator", small_group: null } as const;

export default async function GroupsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.canAny("groups.view", "groups.manage")) return <AccessDenied what="groups" />;
  const overseen = overseenKinds(ctx);
  const [groups, stats, team, unplaced] = await Promise.all([
    listGroups(ctx),
    groupParticipation(ctx),
    ctx.can("groups.create") || overseen.length ? listAssignableTeam(ctx) : [],
    unplacedCounts(ctx),
  ]);
  const manage = ctx.can("groups.manage");
  const canPlace = !!unplaced && ctx.can("people.view");
  const kinds = kindOptions(ctx);
  const sections = GROUP_KINDS.filter((k) => groups.some((g) => g.kind === k) || overseen.includes(k));

  return (
    <div className="animate-rise">
      <PageHeader
        title="Groups"
        description={
          manage || overseen.length
            ? `Sunday school, house fellowships and other groups · ${plural(stats?.groups ?? 0, "active group")} · ${plural(stats?.people ?? 0, "person", "people")} connected`
            : "The groups you lead."
        }
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href={`/w/${org}/groups/reports`}>Weekly reports</Link>
            </Button>
            {canPlace && (
              <Button asChild variant="secondary">
                <Link href={`/w/${org}/groups/placement`}>Placement</Link>
              </Button>
            )}
            {ctx.can("people.view") && overseen.some((k) => k !== "sunday_school") && (
              <Button asChild variant="secondary">
                <Link href={`/w/${org}/groups/multiply`}>Ready to multiply</Link>
              </Button>
            )}
            {ctx.can("groups.create") && <NewGroupButton slug={org} team={team} canChangeLeaders={manage || overseen.length > 0} kinds={kinds} />}
          </>
        }
      />

      {canPlace && unplaced && unplaced.sundaySchool + unplaced.fellowship > 0 && (
        <Link
          href={`/w/${org}/groups/placement?missing=any`}
          className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-amber-200 bg-amber-50 px-5 py-3.5 text-[14px] text-amber-900 hover:bg-amber-100/70 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          data-testid="unplaced-banner"
        >
          <span className="font-semibold">Not everyone is placed yet.</span>
          {overseen.includes("sunday_school") && <span>{plural(unplaced.sundaySchool, "member")} not in a Sunday school class</span>}
          {overseen.includes("house_fellowship") && <span>{plural(unplaced.fellowship, "member")} not in a house fellowship</span>}
          <span className="ml-auto font-medium underline">Place them →</span>
        </Link>
      )}

      {groups.length === 0 && sections.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CircleDot />}
            title={manage ? "No groups yet" : "You're not leading a group yet"}
            description={
              manage
                ? "Start with your Sunday school classes and house fellowships, then place every member in one of each."
                : "When an administrator makes you a teacher or leader, your class or fellowship will appear here."
            }
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-10">
          {sections.map((kind) => {
            const info = GROUP_KIND_INFO[kind];
            const Icon = ICON[kind];
            const list = groups.filter((g) => g.kind === kind);
            const overseerKey = OVERSEER_KEY[kind];
            const overseers = overseerKey ? team.filter((t) => t.roleKey === overseerKey).map((t) => t.name) : [];
            return (
              <section key={kind} aria-labelledby={`kind-${kind}`}>
                <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h2 id={`kind-${kind}`} className="flex items-center gap-2 text-[17px] font-semibold">
                      <Icon className="size-[18px] text-emerald-700" /> {info.plural}
                    </h2>
                    {overseerKey && (manage || overseen.length > 0) && (
                      <p className="mt-0.5 text-[13px] text-sand-500">
                        {overseers.length ? `${info.overseer}: ${overseers.join(", ")}` : `No ${info.overseer} yet. Give someone that role in Administration → Team.`}
                      </p>
                    )}
                  </div>
                  <span className="text-[13px] text-sand-500">{plural(list.length, kind === "sunday_school" ? "class" : kind === "house_fellowship" ? "fellowship" : "group", kind === "sunday_school" ? "classes" : undefined)}</span>
                </div>
                {list.length === 0 ? (
                  <Card className="px-5 py-6 text-[14px] text-sand-500">
                    {kind === "sunday_school" ? "No Sunday school classes yet. Create one with New group → Sunday school class." : kind === "house_fellowship" ? "No house fellowships yet. Create one for each area with New group → House fellowship." : "No other groups."}
                  </Card>
                ) : (
                  <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {list.map((g) => (
                      <li key={g.id}>
                        <Link href={`/w/${org}/groups/${g.id}`} className="flex h-full flex-col rounded-lg border border-sand-200 bg-surface p-5 shadow-card transition-shadow hover:shadow-pop">
                          <div className="mb-2 flex items-start justify-between gap-2">
                            <h3 className="text-[15px] font-semibold">{g.name}</h3>
                            {!g.isActive && <Badge>Inactive</Badge>}
                          </div>
                          <p className="text-[13px] text-sand-600">{[g.meetingDay, g.meetingTime].filter(Boolean).join(" · ") || "Meeting time not set"}</p>
                          {g.location && (
                            <p className="mt-1 flex items-center gap-1 text-[13px] text-sand-500">
                              <MapPin className="size-3.5" /> {g.location}
                            </p>
                          )}
                          <div className="mt-auto flex items-center justify-between pt-4 text-xs text-sand-500">
                            <span>
                              {plural(g.members, "member")} · {g.leaderName ? `${info.leader}: ${g.leaderName}` : `No ${info.leader.toLowerCase()}`}
                            </span>
                            <span>{g.lastMet ? `Met ${relative(g.lastMet)}` : "No meetings yet"}</span>
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
