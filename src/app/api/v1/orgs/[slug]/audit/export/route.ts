import { apiError } from "@/server/api";
import { clientInfo } from "@/server/auth/session";
import { requireOrg } from "@/server/authz/context";
import { cleanAuditFilters, exportAuditCsv } from "@/server/services/audit";

/** GET /api/v1/orgs/:slug/audit/export — the audit log as CSV (audit.view), with the page's filters. Recorded in the log. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const ctx = await requireOrg(slug, "audit.view", { allowWhileDeleting: true });
    const { ip } = await clientInfo();
    const u = new URL(req.url).searchParams;
    const filters = cleanAuditFilters(Object.fromEntries(["actor", "kind", "from", "to", "q"].map((k) => [k, u.get(k) ?? undefined])));
    const csv = await exportAuditCsv(ctx, filters, ip);
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}-audit-log-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return apiError(e);
  }
}
