import { apiError } from "@/server/api";
import { clientInfo } from "@/server/auth/session";
import { requireOrg } from "@/server/authz/context";
import { exportPeopleCsv } from "@/server/services/people";

/** GET /api/v1/orgs/:slug/people/export — CSV export (people.export), audited. Takes the People list filters. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const ctx = await requireOrg(slug, "people.export", { allowWhileDeleting: true });
    const { ip } = await clientInfo();
    const u = new URL(req.url).searchParams;
    const f = Object.fromEntries(["q", "status", "tag", "group", "ministry", "age", "gender", "dateField", "field", "value", "from", "to"].map((k) => [k, u.get(k) ?? undefined]));
    const csv = await exportPeopleCsv(ctx, ip, f);
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}-people-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (e) {
    return apiError(e);
  }
}
