import { Download, Upload, UsersRound } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { FilterTabs, Pagination, SearchForm } from "@/components/app/filters";
import { StatusBadge } from "@/components/app/status";
import { AddPersonButton } from "@/components/people/add-person";
import { Button } from "@/components/ui/button";
import { Avatar, Badge, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { formatDate, relative } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { listAbsentPeople } from "@/server/services/absence";
import { getOrganizationProfile } from "@/server/services/organizations";
import { listAssignableTeam, listPeople, peopleStatusCounts } from "@/server/services/people";

export const metadata = { title: "People" };

type SP = { q?: string; status?: string; tag?: string; page?: string; view?: string };

export default async function PeoplePage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<SP> }) {
  const { org } = await params;
  const sp = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("people.view")) return <AccessDenied what="the people directory" />;
  const base = `/w/${org}/people`;
  const attentionView = sp.view === "attention";
  const page = Math.max(1, Number(sp.page) || 1);

  const [counts, result, absent, team, profile] = await Promise.all([
    peopleStatusCounts(ctx),
    attentionView ? null : listPeople(ctx, { q: sp.q, status: sp.status, tag: sp.tag, page, pageSize: 25 }),
    attentionView ? listAbsentPeople(ctx) : null,
    ctx.can("people.create") ? listAssignableTeam(ctx) : [],
    ctx.can("people.create") ? getOrganizationProfile(ctx) : null,
  ]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const qs = (o: Partial<SP>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: sp.q, status: sp.status, tag: sp.tag, ...o })) if (v) p.set(k, String(v));
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };

  return (
    <div className="animate-rise">
      <PageHeader
        title="People"
        description={`${total.toLocaleString()} people in your church family.`}
        actions={
          <>
            {ctx.can("people.export") && (
              <Button variant="secondary" asChild>
                <a href={`/api/v1/orgs/${org}/people/export`}>
                  <Download /> Export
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
                <AddPersonButton slug={org} team={team} ministries={profile?.settings.ministries ?? []} />
              </>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <FilterTabs
          label="Filter people"
          active={attentionView ? "attention" : (sp.status ?? "all")}
          items={[
            { key: "all", label: "Everyone", href: base, count: total },
            { key: "visitor", label: "Visitors", href: `${base}?status=visitor`, count: counts.visitor ?? 0 },
            { key: "regular", label: "Regulars", href: `${base}?status=regular`, count: counts.regular ?? 0 },
            { key: "member", label: "Members", href: `${base}?status=member`, count: counts.member ?? 0 },
            { key: "inactive", label: "Inactive", href: `${base}?status=inactive`, count: counts.inactive ?? 0 },
            { key: "attention", label: "Engagement changed", href: `${base}?view=attention` },
          ]}
        />
        {!attentionView && <SearchForm defaultValue={sp.q} placeholder="Search by name, phone or email" hidden={{ status: sp.status, tag: sp.tag }} />}
      </div>
      {sp.tag && (
        <p className="mb-3 text-sm text-sand-600">
          Tagged <Badge tone="emerald">{sp.tag}</Badge>{" "}
          <Link href={qs({ tag: undefined, page: undefined })} className="ml-1 text-emerald-700 hover:underline">
            Clear
          </Link>
        </p>
      )}

      {attentionView && absent ? (
        <Card>
          <div className="border-b border-sand-100 px-5 py-4 text-sm text-sand-600">
            These people usually come but haven&apos;t been seen at a service, group or event in {absent.weeks} week{absent.weeks === 1 ? "" : "s"}. This isn&apos;t a judgement — just an
            invitation to check in.
          </div>
          {absent.people.length === 0 ? (
            <EmptyState
              icon={<UsersRound />}
              title="No changes in engagement"
              description={absent.enoughRecords ? "Everyone who usually comes has been seen recently." : "Take roll-call at services or groups for a few weeks, and anyone who stops coming will show here."}
            />
          ) : (
            <ul className="divide-y divide-sand-100">
              {absent.people.map((p) => (
                <li key={p.id}>
                  <Link href={`${base}/${p.id}`} className="flex items-center gap-3 px-5 py-3.5 hover:bg-sand-50">
                    <Avatar name={`${p.firstName} ${p.lastName}`} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{`${p.firstName} ${p.lastName}`}</span>
                      <span className="block text-xs text-sand-500">{p.lastSeen ? `Last seen ${formatDate(p.lastSeen)}` : "Not seen recently"} · consider checking in</span>
                    </span>
                    <StatusBadge value={p.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : result && result.rows.length === 0 ? (
        <Card>
          {sp.q || sp.status || sp.tag ? (
            <EmptyState icon={<UsersRound />} title="No one matches that search" description="Try a different name, phone number or filter." />
          ) : (
            <EmptyState
              icon={<UsersRound />}
              title="No people have been added yet"
              description="Import or add your first person."
              action={ctx.can("people.create") ? <AddPersonButton slug={org} team={team} ministries={profile?.settings.ministries ?? []} /> : null}
            />
          )}
        </Card>
      ) : result ? (
        <>
          {/* Desktop table */}
          <Card className="hidden overflow-hidden md:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-sand-200 bg-sand-50/60 text-left text-xs font-medium text-sand-500">
                  <th className="px-5 py-3 font-medium">Name</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium">Contact</th>
                  <th className="px-3 py-3 font-medium">Leader</th>
                  <th className="px-5 py-3 text-right font-medium">Last seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sand-100">
                {result.rows.map((p) => (
                  <tr key={p.id} className="group relative hover:bg-sand-50">
                    <td className="px-5 py-3">
                      <Link href={`${base}/${p.id}`} className="flex items-center gap-3 after:absolute after:inset-0">
                        <Avatar name={`${p.firstName} ${p.lastName}`} size="sm" />
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-ink">{`${p.preferredName || p.firstName} ${p.lastName}`}</span>
                          {(p.householdName || p.tags.length > 0) && (
                            <span className="block truncate text-xs text-sand-500">{[p.householdName, ...p.tags.slice(0, 3)].filter(Boolean).join(" · ")}</span>
                          )}
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge value={p.status} />
                    </td>
                    <td className="px-3 py-3 text-sand-600">
                      <span className="block truncate">{p.phone ?? "—"}</span>
                      <span className="block max-w-56 truncate text-xs text-sand-500">{p.email}</span>
                    </td>
                    <td className="px-3 py-3 text-sand-600">{p.leaderName ?? <span className="text-sand-400">—</span>}</td>
                    <td className="px-5 py-3 text-right text-sand-500 tabular">{p.lastSeen ? relative(p.lastSeen) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          {/* Mobile cards */}
          <ul className="flex flex-col gap-2 md:hidden">
            {result.rows.map((p) => (
              <li key={p.id}>
                <Link href={`${base}/${p.id}`} className="flex items-center gap-3 rounded-lg border border-sand-200 bg-surface p-3.5 shadow-card active:bg-sand-50">
                  <Avatar name={`${p.firstName} ${p.lastName}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">{`${p.preferredName || p.firstName} ${p.lastName}`}</span>
                    <span className="block truncate text-[13px] text-sand-500">
                      {p.phone ?? p.email ?? "No contact details"}
                      {p.householdName && ` · ${p.householdName}`}
                    </span>
                  </span>
                  <StatusBadge value={p.status} />
                </Link>
              </li>
            ))}
          </ul>
          <Pagination page={result.page} pageSize={result.pageSize} total={result.total} href={(p) => qs({ page: String(p) })} />
        </>
      ) : null}
    </div>
  );
}
