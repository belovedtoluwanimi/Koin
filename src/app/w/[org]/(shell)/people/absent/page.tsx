import { ChevronLeft, UsersRound } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { FilterTabs } from "@/components/app/filters";
import { AbsenceReviewCard, BulkAssignBar, ScanButton, type ReviewView } from "@/components/people/absence-review";
import { SubmitButton } from "@/components/ui/form";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { toWhatsAppNumber, whatsAppLink } from "@/lib/phone";
import { requireOrgPage } from "@/server/authz/context";
import { listAbsenceReviews, type ReviewScope } from "@/server/services/absence";
import { consentProblem } from "@/server/services/consent";
import { listAssignableTeam } from "@/server/services/people";
import { getOrganizationProfile } from "@/server/services/organizations";

export const metadata = { title: "Not seen lately" };

export default async function AbsentPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ scope?: string; group?: string }> }) {
  const { org } = await params;
  const sp = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.canAny("people.view", "groups.view")) return <AccessDenied what="absence reviews" />;
  const leader = ctx.can("people.edit");
  const scope: ReviewScope = leader && ["all", "unassigned", "closed"].includes(sp.scope ?? "") ? (sp.scope as ReviewScope) : "mine";
  const base = `/w/${org}/people/absent`;

  const [rows, team, profile] = await Promise.all([
    listAbsenceReviews(ctx, scope),
    leader ? listAssignableTeam(ctx) : [],
    leader ? getOrganizationProfile(ctx) : null,
  ]);
  const groupNames = [...new Set(rows.map((r) => r.groupName).filter((g): g is string => !!g))].sort();
  const shown = sp.group ? rows.filter((r) => r.groupName === sp.group) : rows;

  const reviews: ReviewView[] = shown.map((r) => {
    const name = `${r.firstName} ${r.lastName}`.trim();
    const wa = toWhatsAppNumber(r.phone, ctx.org.country, ctx.org.timezone);
    const whatsapp = !r.phone ? `${r.firstName} doesn't have a phone number yet.` : consentProblem(r, "whatsapp");
    const email = !r.email ? `${r.firstName} doesn't have an email address yet.` : consentProblem(r, "email");
    return {
      id: r.id,
      status: r.status,
      name,
      firstName: r.preferredName || r.firstName,
      personHref: ctx.can("people.view") ? `/w/${org}/people/${r.personId}` : null,
      lastSeen: r.lastSeen,
      groupName: r.groupName,
      assigneeName: r.assigneeName,
      because: r.assignedBecause,
      outcome: r.outcome,
      draft: r.draft,
      message: r.messageId ? { status: r.messageStatus ?? "queued", reason: r.messageReason } : null,
      channels: { whatsapp, email },
      waLink: wa && !r.whatsappOptOutAt ? whatsAppLink(wa, r.draft) : null,
    };
  });
  const weeks = profile?.settings.absenceThresholdWeeks;

  return (
    <div className="animate-rise">
      <Link href={`/w/${org}/people`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> People
      </Link>
      <PageHeader
        title="Not seen lately"
        description={`People who usually come but haven't been at a service, group or event${weeks ? ` in ${weeks} week${weeks === 1 ? "" : "s"}` : " lately"}. This isn't a judgement, just an invitation to check in. Nothing is sent without your approval.`}
        actions={leader ? <ScanButton slug={org} /> : null}
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {leader ? (
          <FilterTabs
            label="Absence reviews"
            active={scope}
            items={[
              { key: "mine", label: "Mine", href: base },
              { key: "all", label: "All open", href: `${base}?scope=all` },
              { key: "unassigned", label: "Unassigned", href: `${base}?scope=unassigned` },
              { key: "closed", label: "Closed", href: `${base}?scope=closed` },
            ]}
          />
        ) : (
          <span />
        )}
        {groupNames.length > 0 && (
          <form method="get" className="flex items-center gap-2">
            {scope !== "mine" && <input type="hidden" name="scope" value={scope} />}
            <label htmlFor="group" className="text-[13px] text-sand-600">
              Group
            </label>
            <select id="group" name="group" defaultValue={sp.group ?? ""} className="h-9 rounded-md border border-sand-200 bg-surface px-2 text-sm">
              <option value="">All groups</option>
              {groupNames.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
            <SubmitButton size="sm" variant="secondary">
              Show
            </SubmitButton>
          </form>
        )}
      </div>

      {leader && scope !== "closed" && reviews.length > 0 && <BulkAssignBar slug={org} team={team.map((t) => ({ id: t.id, name: t.name }))} />}

      {reviews.length === 0 ? (
        <Card>
          <EmptyState
            icon={<UsersRound />}
            title={scope === "closed" ? "Nothing closed yet" : "No one to check on right now"}
            description={
              scope === "mine"
                ? "When someone you look after stops coming, they'll appear here with a message drafted for you to check."
                : "KOIN checks attendance every day. Keep taking roll-call at services and groups to keep this accurate."
            }
          />
        </Card>
      ) : (
        <ul className="flex flex-col gap-2">
          {reviews.map((r) => (
            <AbsenceReviewCard key={r.id} slug={org} review={r} selectable={leader} />
          ))}
        </ul>
      )}
    </div>
  );
}
