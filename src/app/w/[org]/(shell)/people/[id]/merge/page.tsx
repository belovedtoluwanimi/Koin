import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessDenied } from "@/components/app/access-denied";
import { MergeButton } from "@/components/people/merge-button";
import { Card, PageHeader } from "@/components/ui/primitives";
import { label } from "@/lib/constants";
import { requireOrgPage } from "@/server/authz/context";
import { NotFoundError, ValidationError } from "@/server/errors";
import { displayName } from "@/server/services/people";
import { mergePreview } from "@/server/services/people-tools";

export const metadata: Metadata = { title: "Merge duplicates" };

const HOLDS = [
  ["attendance", "Attendance records"],
  ["groups", "Groups"],
  ["gifts", "Gifts"],
  ["followUps", "Follow-up journeys"],
  ["care", "Care cases"],
  ["prayer", "Prayer requests"],
  ["discipleship", "Discipleship pathways"],
  ["messages", "Messages"],
] as const;

export default async function MergePage({ params, searchParams }: { params: Promise<{ org: string; id: string }>; searchParams: Promise<{ with?: string; keep?: string }> }) {
  const { org, id } = await params;
  const sp = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("people.edit") || !ctx.can("people.delete")) return <AccessDenied what="merging people" />;
  const otherId = sp.with ?? "";
  // Which record to keep: this one, unless "keep" says otherwise.
  const [keepId, mergeId] = sp.keep === otherId ? [otherId, id] : [id, otherId];
  let preview;
  try {
    preview = await mergePreview(ctx, keepId, mergeId);
  } catch (e) {
    if (e instanceof NotFoundError || e instanceof ValidationError) notFound();
    throw e;
  }
  const { keep, other } = preview;
  const base = `/w/${org}/people`;
  const rows: [string, (p: typeof keep.person) => string][] = [
    ["Name", (p) => displayName(p)],
    ["Phone", (p) => p.phone ?? ""],
    ["Email", (p) => p.email ?? ""],
    ["Status", (p) => label(p.status)],
    ["Date of birth", (p) => p.dateOfBirth ?? ""],
    ["First visit", (p) => p.firstVisitAt ?? ""],
    ["Address", (p) => [p.address, p.city].filter(Boolean).join(", ")],
    ["Tags", (p) => p.tags.join(", ")],
  ];

  return (
    <>
      <PageHeader
        eyebrow={<Link href={`${base}/${id}`} className="hover:underline">Back to the profile</Link>}
        title="Merge duplicate records"
        description="Everything linked to the second record moves to the one you keep: attendance, groups, gifts, follow-up, care, prayer, discipleship, messages and the timeline. Blank details are filled in from the second record. This can't be undone."
      />
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-sand-200 bg-sand-50 text-left text-[12px] text-sand-500">
              <th className="px-5 py-2.5 font-medium" scope="col"></th>
              <th className="px-4 py-2.5 font-medium" scope="col">
                Keep this record
              </th>
              <th className="px-4 py-2.5 font-medium" scope="col">
                Merge this one into it{" "}
                <Link href={`${base}/${id}/merge?with=${otherId}&keep=${mergeId}`} className="ml-2 font-normal text-emerald-700 hover:underline">
                  Swap
                </Link>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sand-100">
            {rows.map(([name, get]) => (
              <tr key={name}>
                <th scope="row" className="px-5 py-2 text-left font-medium text-sand-600">
                  {name}
                </th>
                <td className="px-4 py-2">{get(keep.person) || <span className="text-sand-400">—</span>}</td>
                <td className="px-4 py-2">{get(other.person) || <span className="text-sand-400">—</span>}</td>
              </tr>
            ))}
            {HOLDS.map(([k, name]) => (
              <tr key={k}>
                <th scope="row" className="px-5 py-2 text-left font-medium text-sand-600">
                  {name}
                </th>
                <td className="px-4 py-2 tabular">{keep.holds[k]}</td>
                <td className="px-4 py-2 tabular">{other.holds[k]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <div className="mt-6 flex items-center gap-3">
        <MergeButton slug={org} keepId={keep.person.id} otherId={other.person.id} keepName={displayName(keep.person)} otherName={displayName(other.person)} />
        <Link href={`${base}/${id}`} className="text-sm text-sand-600 hover:underline">
          Cancel
        </Link>
      </div>
    </>
  );
}
