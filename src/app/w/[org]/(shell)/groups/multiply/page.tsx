import { ChevronLeft, GitFork, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { MultiplyButton } from "@/components/groups/multiply";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { requireOrgPage } from "@/server/authz/context";
import { overseenKinds } from "@/server/services/groups";
import { MULTIPLY_AT, NEARLY_AT, multiplySuggestions } from "@/server/services/multiplication";
import { listAssignableTeam } from "@/server/services/people";

export const metadata = { title: "Ready to multiply" };

export default async function MultiplyPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  const kinds = overseenKinds(ctx).filter((k) => k !== "sunday_school");
  if (!kinds.length || !ctx.can("people.view")) return <AccessDenied what="group multiplication" />;
  const [suggestions, team] = await Promise.all([multiplySuggestions(ctx), listAssignableTeam(ctx)]);
  const teamOptions = team.map((t) => ({ id: t.id, name: t.name }));

  return (
    <div className="animate-rise">
      <Link href={`/w/${org}/groups`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> Groups
      </Link>
      <PageHeader
        title="Ready to multiply"
        description={`House fellowships and groups averaging ${MULTIPLY_AT} or more at their meetings are ready to become two. From ${NEARLY_AT}, and growing, they're getting close. Based on the weekly reports from the last 12 weeks.`}
      />
      {suggestions.length === 0 ? (
        <Card>
          <EmptyState
            icon={<GitFork />}
            title="No groups are ready yet"
            description={`When a group's weekly reports show about ${NEARLY_AT} or more people at each meeting, it shows up here with a plan for starting a new group.`}
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-4">
          {suggestions.map((s) => (
            <li key={s.groupId}>
              <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start" data-testid="multiply-suggestion">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/w/${org}/groups/${s.groupId}`} className="text-base font-semibold hover:underline">
                      {s.name}
                    </Link>
                    {s.stage === "ready" ? <Badge tone="emerald">Ready to multiply</Badge> : <Badge tone="warning">Getting close</Badge>}
                  </div>
                  <p className="mt-1 text-sm text-sand-500">
                    {s.leaderName ? `Led by ${s.leaderName}` : "No leader"}
                    {s.location ? ` · ${s.location}` : ""} · {s.members} {s.members === 1 ? "member" : "members"}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-6">
                    <div>
                      <p className="tabular text-2xl font-semibold">{Math.round(s.average)}</p>
                      <p className="text-xs text-sand-500">average at meetings</p>
                    </div>
                    <div>
                      <p className="tabular flex items-center gap-1 text-2xl font-semibold">
                        {s.trend > 0 ? <TrendingUp className="size-5 text-emerald-600" /> : s.trend < 0 ? <TrendingDown className="size-5 text-sand-400" /> : null}
                        {s.trend > 0 ? "+" : ""}
                        {Math.round(s.trend)}
                      </p>
                      <p className="text-xs text-sand-500">change lately</p>
                    </div>
                    <div>
                      <p className="tabular text-2xl font-semibold">{s.visitors}</p>
                      <p className="text-xs text-sand-500">visitors</p>
                    </div>
                  </div>
                  <ul className="mt-3 list-disc pl-5 text-sm text-sand-700">
                    {s.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
                {ctx.can("groups.create") || ctx.can("groups.manage") ? <MultiplyButton slug={org} s={s} team={teamOptions} /> : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
