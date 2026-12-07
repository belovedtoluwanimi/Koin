import { apiError } from "@/server/api";
import { clientInfo } from "@/server/auth/session";
import { requireOrg } from "@/server/authz/context";
import { NotFoundError } from "@/server/errors";
import { auditReportExport, REPORT_TABLE_KEYS, reportTables, summaryTable, tableCsv, type ReportTableKey } from "@/server/services/report-tables";
import { reportsOverview, resolvePeriod } from "@/server/services/reports";

/** GET /api/v1/orgs/:slug/reports/export?section=&days=|from=&to= — one report section as CSV (reports.view), audited. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const ctx = await requireOrg(slug, "reports.view");
    const u = new URL(req.url).searchParams;
    const section = u.get("section") as ReportTableKey;
    if (!REPORT_TABLE_KEYS.includes(section)) throw new NotFoundError("There's no report with that name.");
    const period = await resolvePeriod(ctx, { days: u.get("days") ?? undefined, from: u.get("from") ?? undefined, to: u.get("to") ?? undefined });
    const table = section === "summary" ? summaryTable(await reportsOverview(ctx, period)) : (await reportTables(ctx, period, section))[0];
    // A section the viewer's role can't see is reported as missing, not forbidden.
    if (!table) throw new NotFoundError("There's no report with that name.");
    const { ip } = await clientInfo();
    await auditReportExport(ctx, section, period, ip);
    return new Response(tableCsv(table), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}-${section.replace("_", "-")}-${period.from}-to-${period.to}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return apiError(e);
  }
}
