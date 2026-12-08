import type { Metadata } from "next";
import Link from "next/link";
import { Download, ScrollText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/form";
import { AccessDenied } from "@/components/app/access-denied";
import { Avatar, Card, EmptyState, PageHeader } from "@/components/ui/primitives";
import { formatDateTime } from "@/lib/utils";
import { requireOrgPage } from "@/server/authz/context";
import { auditFilterOptions, cleanAuditFilters, listAuditLog, type AuditFilters } from "@/server/services/audit";

export const metadata: Metadata = { title: "Audit Log" };
const PAGE = 50;

/** The filters as a query string (for paging and the download link). */
const query = (f: AuditFilters, extra: Record<string, string> = {}) => {
  const q = new URLSearchParams({ ...(f as Record<string, string>), ...extra }).toString();
  return q ? `?${q}` : "";
};

export default async function AuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ org: string }>;
  searchParams: Promise<{ before?: string; actor?: string; kind?: string; from?: string; to?: string; q?: string }>;
}) {
  const { org } = await params;
  const { before, ...raw } = await searchParams;
  const ctx = await requireOrgPage(org);
  if (!ctx.can("audit.view")) return <AccessDenied what="the audit log" />;
  const filters = cleanAuditFilters(raw);
  const filtered = Object.keys(filters).length > 0;
  const beforeDate = before && !Number.isNaN(Date.parse(before)) ? new Date(before) : undefined;
  const [rows, options] = await Promise.all([listAuditLog(ctx, { before: beforeDate, limit: PAGE, filters }), auditFilterOptions(ctx)]);
  const last = rows.at(-1);

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Audit Log"
        description="A permanent record of sign-ins, access changes, exports and sensitive activity in your workspace."
        actions={
          <Button asChild variant="secondary">
            <a href={`/api/v1/orgs/${org}/audit/export${query(filters)}`} data-testid="audit-export">
              <Download /> {filtered ? "Download these (CSV)" : "Download (CSV)"}
            </a>
          </Button>
        }
      />
      <Card className="mb-4 p-4">
        <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_0.8fr_0.8fr_auto]" data-testid="audit-filters">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="audit-q">Search</Label>
            <Input id="audit-q" name="q" type="search" defaultValue={filters.q} placeholder="e.g. export, password, Sarah" maxLength={100} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="audit-actor">Who</Label>
            <Select id="audit-actor" name="actor" defaultValue={filters.actor ?? ""}>
              <option value="">Everyone</option>
              {options.actors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
              <option value="system">KOIN system</option>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="audit-kind">What</Label>
            <Select id="audit-kind" name="kind" defaultValue={filters.kind ?? ""}>
              <option value="">Everything</option>
              {options.kinds.map((k) => (
                <option key={k.key} value={k.key}>
                  {k.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="audit-from">From</Label>
            <Input id="audit-from" name="from" type="date" defaultValue={filters.from} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="audit-to">To</Label>
            <Input id="audit-to" name="to" type="date" defaultValue={filters.to} />
          </div>
          <div className="flex items-end gap-2">
            <Button type="submit">Filter</Button>
            {filtered && (
              <Button asChild variant="ghost">
                <Link href={`/w/${org}/admin/audit`}>Clear</Link>
              </Button>
            )}
          </div>
        </form>
      </Card>
      <Card>
        {rows.length === 0 ? (
          <EmptyState
            icon={<ScrollText />}
            title={beforeDate ? "No older entries" : filtered ? "Nothing matches these filters" : "Nothing recorded yet"}
            description={filtered ? "Try a wider date range, or clear the filters." : "Sensitive actions will appear here as your team uses KOIN."}
          />
        ) : (
          <ul className="divide-y divide-sand-100">
            {rows.map((r) => (
              <li key={r.id} className="flex gap-3 px-4 py-3.5 sm:px-5" data-testid="audit-entry">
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
          <Link href={`/w/${org}/admin/audit${query(filters)}`} className="text-sm font-medium text-emerald-700 hover:underline">
            ← Newest
          </Link>
        ) : (
          <span />
        )}
        {rows.length === PAGE && last && (
          <Link href={`/w/${org}/admin/audit${query(filters, { before: last.createdAt.toISOString() })}`} className="text-sm font-medium text-emerald-700 hover:underline">
            Older entries →
          </Link>
        )}
      </div>
    </>
  );
}
