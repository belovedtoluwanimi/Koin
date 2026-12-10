import { Archive, Download, Upload, UsersRound } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AccessDenied } from "@/components/app/access-denied";
import { FilterTabs, Pagination, SearchForm } from "@/components/app/filters";
import { AddPersonButton } from "@/components/people/add-person";
import { PeopleFilters } from "@/components/people/people-filters";
import { PeopleTable, type PeopleRow } from "@/components/people/people-table";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { requireOrgPage } from "@/server/authz/context";
import { listCustomFields } from "@/server/services/custom-fields";
import { fileUrl } from "@/lib/files";
import { getOrganizationProfile } from "@/server/services/organizations";
import { AGE_BANDS, listAssignableTeam, listPeople, peopleStatusCounts } from "@/server/services/people";
import { peopleFilterOptions } from "@/server/services/people-tools";
import { pendingChangeCount } from "@/server/services/member-changes";

export const metadata = { title: "People" };

type SP = { q?: string; status?: string; tag?: string; group?: string; ministry?: string; age?: string; gender?: string; dateField?: string; field?: string; value?: string; from?: string; to?: string; page?: string; view?: string };
const FILTERS = ["q", "status", "tag", "group", "ministry", "age", "gender", "dateField", "field", "value", "from", "to"] as const;

export default async function PeoplePage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<SP> }) {
  const { org } = await params;
  const sp = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("people.view")) return <AccessDenied what="the people directory" />;
  const base = `/w/${org}/people`;
  if (sp.view === "attention") redirect(`${base}/absent`);
  const archived = sp.view === "archived" && ctx.can("people.delete");
  const page = Math.max(1, Number(sp.page) || 1);
  const filter = Object.fromEntries(FILTERS.map((k) => [k, sp[k] || undefined])) as Record<(typeof FILTERS)[number], string | undefined>;
  const canEdit = ctx.can("people.edit");
  const canArchive = ctx.can("people.delete");

  const [counts, result, team, profile, options, fields, changes] = await Promise.all([
    peopleStatusCounts(ctx),
    listPeople(ctx, { ...filter, archived, page, pageSize: 25 }),
    ctx.can("people.create") || canEdit ? listAssignableTeam(ctx) : [],
    ctx.can("people.create") ? getOrganizationProfile(ctx) : null,
    peopleFilterOptions(ctx),
    listCustomFields(ctx),
    pendingChangeCount(ctx),
  ]);
  const addButton = (
    <AddPersonButton slug={org} team={team} ministries={profile?.settings.ministries ?? []} customFields={fields} autoNumber={profile?.settings.membershipAuto} />
  );
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const qs = (o: Partial<SP>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filter, view: archived ? "archived" : undefined, ...o })) if (v) p.set(k, String(v));
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };
  const advanced = ["group", "ministry", "age", "gender", "from", "to", "tag", "field"].some((k) => filter[k as keyof typeof filter]);
  const filtered = Object.values(filter).some(Boolean);
  const exportQs = new URLSearchParams(Object.entries(filter).filter(([, v]) => v) as [string, string][]).toString();
  const rows: PeopleRow[] = result.rows.map((p) => ({
    id: p.id,
    name: `${p.preferredName || p.firstName} ${p.lastName}`.trim(),
    photo: fileUrl(p.photoFileId),
    status: p.status,
    phone: p.phone,
    email: p.email,
    leaderName: p.leaderName,
    lastSeen: p.lastSeen,
    detail: [p.householdName, ...p.tags.slice(0, 3)].filter(Boolean).join(" · "),
    archivedAt: p.deletedAt ? p.deletedAt.toISOString() : null,
    merged: !!p.mergedIntoId,
  }));

  return (
    <div className="animate-rise">
      <PageHeader
        title="People"
        description={`${total.toLocaleString()} people in your church family.`}
        actions={
          <>
            {changes > 0 && (
              <Button variant="secondary" asChild>
                <Link href={`${base}/changes`}>
                  Profile changes <span className="rounded-full bg-emerald-600 px-1.5 text-[12px] text-white tabular">{changes}</span>
                </Link>
              </Button>
            )}
            {ctx.can("people.export") && (
              <Button variant="secondary" asChild>
                <a href={`/api/v1/orgs/${org}/people/export${exportQs ? `?${exportQs}` : ""}`}>
                  <Download /> {filtered ? "Export these" : "Export"}
                </a>
              </Button>
            )}
            {ctx.can("people.create") && (
              <>
                <Button variant="secondary" asChild>
                  <Link href={`${base}/import`}>
                    <Upload /> Import
                  </Link>
                </Button>
                {addButton}
              </>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs
          label="Filter people"
          active={archived ? "archived" : (sp.status ?? "all")}
          items={[
            { key: "all", label: "Everyone", href: base, count: total },
            { key: "visitor", label: "Visitors", href: `${base}?status=visitor`, count: counts.visitor ?? 0 },
            { key: "regular", label: "Regulars", href: `${base}?status=regular`, count: counts.regular ?? 0 },
            { key: "member", label: "Members", href: `${base}?status=member`, count: counts.member ?? 0 },
            { key: "inactive", label: "Inactive", href: `${base}?status=inactive`, count: counts.inactive ?? 0 },
            { key: "absent", label: "Not seen lately", href: `${base}/absent` },
            ...(canArchive ? [{ key: "archived", label: "Archived", href: `${base}?view=archived` }] : []),
          ]}
        />
        <SearchForm defaultValue={sp.q} placeholder="Search by name, phone, email or member no." hidden={{ ...filter, q: undefined, view: archived ? "archived" : undefined }} />
      </div>

      {!archived && (
        <PeopleFilters
          base={base}
          values={sp}
          options={{ groups: options.groups, ministries: options.ministries, tags: options.tags, ageBands: AGE_BANDS.map((x) => ({ key: x.key, label: x.label })), fields }}
          advanced={advanced}
          clearHref={qs({ group: undefined, ministry: undefined, age: undefined, gender: undefined, dateField: undefined, field: undefined, value: undefined, from: undefined, to: undefined, tag: undefined, page: undefined })}
          matches={result.total}
        />
      )}

      {result.rows.length === 0 ? (
        <Card>
          {archived ? (
            <EmptyState icon={<Archive />} title="No archived people" description="People you archive appear here, so you can bring them back if it was a mistake." />
          ) : filtered ? (
            <EmptyState icon={<UsersRound />} title="No one matches that search" description="Try a different name, phone number or filter." />
          ) : (
            <EmptyState
              icon={<UsersRound />}
              title="No people have been added yet"
              description="Import or add your first person."
              action={ctx.can("people.create") ? addButton : null}
            />
          )}
        </Card>
      ) : (
        <>
          <PeopleTable
            slug={org}
            rows={rows}
            total={result.total}
            filter={filter}
            canEdit={canEdit}
            canArchive={canArchive}
            canErase={ctx.membership.isOwner}
            archived={archived}
            options={{ team, groups: options.groups, tags: options.tags }}
          />
          <Pagination page={result.page} pageSize={result.pageSize} total={result.total} href={(p) => qs({ page: String(p) })} />
        </>
      )}
    </div>
  );
}
