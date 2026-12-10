import type { Metadata } from "next";
import Link from "next/link";
import { AccessDenied } from "@/components/app/access-denied";
import { ReviewButtons } from "@/components/people/member-changes";
import { Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { formatDate } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { CHANGE_LABELS, listChangeRequests } from "@/server/services/member-changes";

export const metadata: Metadata = { title: "Profile changes" };

/** Changes members asked for in the member app, waiting to be checked. */
export default async function ProfileChangesPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("people.edit")) return <AccessDenied what="profile changes" />;
  const list = await listChangeRequests(ctx);
  return (
    <div className="animate-rise">
      <PageHeader
        eyebrow={
          <Link href={`/w/${org}/people`} className="hover:underline">
            ← People
          </Link>
        }
        title="Profile changes"
        description="Changes members asked for in the member app, and new details sent on a public form for someone already on file. Approving applies them to their profile."
      />
      {!list.length ? (
        <EmptyState title="Nothing waiting" description="When a member updates their details in the member app, it shows up here for you to check." />
      ) : (
        <div className="flex flex-col gap-4">
          {list.map((r) => (
            <Card key={r.id} className="p-5" aria-label={`Changes from ${r.name}`}>
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <Link href={`/w/${org}/people/${r.personId}`} className="text-[16px] font-semibold hover:underline">
                  {r.name}
                </Link>
                <span className="text-[13px] text-sand-500">{formatDate(r.createdAt)}</span>
              </div>
              <table className="mb-3 w-full text-sm">
                <thead>
                  <tr className="text-left text-[12px] text-sand-500">
                    <th className="py-1 font-medium">Field</th>
                    <th className="py-1 font-medium">Now</th>
                    <th className="py-1 font-medium">Change to</th>
                  </tr>
                </thead>
                <tbody>
                  {r.changes.map((c) => (
                    <tr key={c.field} className="border-t border-sand-100">
                      <td className="py-1.5 pr-3 text-sand-600">{CHANGE_LABELS[c.field] ?? c.field}</td>
                      <td className="py-1.5 pr-3 text-sand-500 line-through decoration-sand-300">{c.from ?? "—"}</td>
                      <td className="py-1.5 font-medium">{c.to ?? "(blank)"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {r.note && <p className="mb-3 rounded-md bg-sand-50 px-3 py-2 text-sm text-sand-700">“{r.note}”</p>}
              <ReviewButtons slug={org} id={r.id} />
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
