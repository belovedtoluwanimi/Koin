import type { Metadata } from "next";
import Link from "next/link";
import { ScrollText } from "lucide-react";
import { AccessDenied } from "@/components/app/access-denied";
import { Avatar, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { formatDateTime } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { listAuditLog } from "@/server/services/audit";

export const metadata: Metadata = { title: "Audit Log" };
const PAGE = 50;

export default async function AuditPage({ params, searchParams }: { params: Promise<{ org: string }>; searchParams: Promise<{ before?: string }> }) {
  const { org } = await params;
  const { before } = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("audit.view")) return <AccessDenied what="the audit log" />;
  const beforeDate = before && !Number.isNaN(Date.parse(before)) ? new Date(before) : undefined;
  const rows = await listAuditLog(ctx, { before: beforeDate, limit: PAGE });
  const last = rows.at(-1);

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Audit Log"
        description="A permanent record of sign-ins, access changes, exports and sensitive activity in your workspace."
      />
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={<ScrollText />} title={beforeDate ? "No older entries" : "Nothing recorded yet"} description="Sensitive actions will appear here as your team uses KOIN." />
        ) : (
          <ul className="divide-y divide-sand-100">
            {rows.map((r) => (
              <li key={r.id} className="flex gap-3 px-4 py-3.5 sm:px-5">
                <Avatar name={r.actorName ?? "System"} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-ink">{r.summary}</p>
                  <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-sand-500">
                    <span>{r.actorName ?? "KOIN system"}</span>
                    <span>·</span>
                    <time dateTime={r.createdAt.toISOString()}>{formatDateTime(r.createdAt, ctx.org.timezone)}</time>
                    {r.ipAddress && (
                      <>
                        <span className="hidden sm:inline">·</span>
                        <span className="hidden sm:inline">{r.ipAddress}</span>
                      </>
                    )}
                  </p>
                </div>
                <code className="hidden h-fit shrink-0 rounded bg-sand-100 px-1.5 py-0.5 text-[11px] text-sand-600 md:block">{r.action}</code>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <div className="mt-4 flex justify-between">
        {beforeDate ? (
          <Link href={`/w/${org}/admin/audit`} className="text-sm font-medium text-emerald-700 hover:underline">
            ← Newest
          </Link>
        ) : (
          <span />
        )}
        {rows.length === PAGE && last && (
          <Link href={`/w/${org}/admin/audit?before=${encodeURIComponent(last.createdAt.toISOString())}`} className="text-sm font-medium text-emerald-700 hover:underline">
            Older entries →
          </Link>
        )}
      </div>
    </>
  );
}
