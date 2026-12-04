import { ChevronLeft, UsersRound } from "lucide-react";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { PlacementTable } from "@/components/groups/placement";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { cn, plural } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { placementList, type PlacementKind } from "@/server/services/groups";

export const metadata = { title: "Placement" };

const FILTERS = [
  ["any", "Not fully placed"],
  ["sunday_school", "No Sunday school class"],
  ["house_fellowship", "No house fellowship"],
  ["all", "Everyone"],
] as const;

export default async function PlacementPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ missing?: string; q?: string }> }) {
  const { org } = await params;
  const sp = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("people.view") || !ctx.canAny("groups.manage", "groups.sunday_school", "groups.house_fellowship")) return <AccessDenied what="placement" />;
  const missing = (["any", "sunday_school", "house_fellowship", "all"].includes(sp.missing ?? "") ? sp.missing : "any") as PlacementKind | "any" | "all";
  const data = await placementList(ctx, { missing: missing === "all" ? undefined : missing, q: sp.q });
  const kinds = data.kinds;
  const filters = FILTERS.filter(([v]) => v === "any" || v === "all" || kinds.includes(v as PlacementKind));

  return (
    <div className="animate-rise">
      <Link href={`/w/${org}/groups`} className="mb-4 inline-flex items-center gap-1 text-[13px] font-medium text-sand-500 hover:text-ink">
        <ChevronLeft className="size-4" /> Groups
      </Link>
      <PageHeader
        title="Placement"
        description="Every member and regular attender should be in one Sunday school class and one house fellowship. Choose from the lists to place people; changes save straight away."
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[13px] text-sand-500">Members and regulars</p>
          <p className="mt-1 text-[24px] font-semibold">{data.totals.people}</p>
        </Card>
        {kinds.includes("sunday_school") && (
          <Card className="p-4">
            <p className="text-[13px] text-sand-500">Not in a Sunday school class</p>
            <p className={cn("mt-1 text-[24px] font-semibold", data.totals.noSundaySchool > 0 && "text-amber-700")} data-testid="no-sunday-school">
              {data.totals.noSundaySchool}
            </p>
          </Card>
        )}
        {kinds.includes("house_fellowship") && (
          <Card className="p-4">
            <p className="text-[13px] text-sand-500">Not in a house fellowship</p>
            <p className={cn("mt-1 text-[24px] font-semibold", data.totals.noFellowship > 0 && "text-amber-700")} data-testid="no-fellowship">
              {data.totals.noFellowship}
            </p>
          </Card>
        )}
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-sand-100 px-5 py-3">
          <nav className="flex flex-wrap gap-1.5" aria-label="Filter">
            {filters.map(([v, l]) => (
              <Link
                key={v}
                href={`/w/${org}/groups/placement?missing=${v}`}
                aria-current={missing === v ? "page" : undefined}
                className={cn(
                  "rounded-full border px-3 py-1 text-[13px]",
                  missing === v ? "border-emerald-600 bg-emerald-600 text-white" : "border-sand-200 text-sand-600 hover:border-sand-300",
                )}
              >
                {l}
              </Link>
            ))}
          </nav>
          <form className="ml-auto">
            <input type="hidden" name="missing" value={missing} />
            <input name="q" defaultValue={sp.q ?? ""} placeholder="Search by name" aria-label="Search by name" className="h-9 rounded-md border border-sand-200 bg-surface px-3 text-[14px]" />
          </form>
        </div>
        {(kinds.includes("sunday_school") && data.options.sunday_school.length === 0) || (kinds.includes("house_fellowship") && data.options.house_fellowship.length === 0) ? (
          <p className="border-b border-sand-100 px-5 py-3 text-[13px] text-sand-600">
            {kinds.includes("sunday_school") && data.options.sunday_school.length === 0 && "You haven't created any Sunday school classes yet. "}
            {kinds.includes("house_fellowship") && data.options.house_fellowship.length === 0 && "You haven't created any house fellowships yet. "}
            <Link href={`/w/${org}/groups`} className="font-medium text-emerald-700 hover:underline">
              Create them on the Groups page
            </Link>
            .
          </p>
        ) : null}
        {data.rows.length === 0 ? (
          <EmptyState
            icon={<UsersRound />}
            title={missing === "all" ? "No members yet" : "Everyone is placed"}
            description={missing === "all" ? "Members and regular attenders appear here once they're added on the People page." : "Every member and regular attender is in a class and a fellowship. Well done."}
          />
        ) : (
          <PlacementTable key={`${missing}-${sp.q ?? ""}-${data.rows.length}`} slug={org} rows={data.rows} kinds={kinds} options={data.options} />
        )}
      </Card>
      <p className="mt-3 text-[13px] text-sand-500">Showing {plural(data.rows.length, "person", "people")}. Visitors are placed once they become regular attenders or members.</p>
    </div>
  );
}
