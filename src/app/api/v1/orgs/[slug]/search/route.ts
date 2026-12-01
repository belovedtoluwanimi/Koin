import { NextResponse } from "next/server";
import { apiError, noStore } from "@/server/api";
import { requireOrg } from "@/server/authz/context";
import { rateLimit } from "@/server/rate-limit";
import { searchAll } from "@/server/services/search";

/** GET /api/v1/orgs/:slug/search?q= — permission-filtered global search. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const ctx = await requireOrg(slug);
    await rateLimit(`search:${ctx.userId}`, 120, 60);
    const q = new URL(req.url).searchParams.get("q") ?? "";
    return NextResponse.json({ results: await searchAll(ctx, q) }, { headers: noStore });
  } catch (e) {
    return apiError(e);
  }
}
