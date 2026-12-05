import { apiError } from "@/server/api";
import { clientInfo } from "@/server/auth/session";
import { requireOrg } from "@/server/authz/context";
import { exportDonationsCsv } from "@/server/services/giving";

/** GET /api/v1/orgs/:slug/giving/export?fund=&method=&from=&to=&person= — giving CSV (giving.manage), audited. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const ctx = await requireOrg(slug, "giving.manage", { allowWhileDeleting: true });
    const u = new URL(req.url).searchParams;
    const { ip } = await clientInfo();
    const csv = await exportDonationsCsv(
      ctx,
      {
        fundId: u.get("fund") ?? undefined,
        method: u.get("method") ?? undefined,
        from: u.get("from") ?? undefined,
        to: u.get("to") ?? undefined,
        personId: u.get("person") ?? undefined,
      },
      ip,
    );
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}-giving-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return apiError(e);
  }
}
