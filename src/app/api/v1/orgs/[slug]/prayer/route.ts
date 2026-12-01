import { NextResponse } from "next/server";
import { apiError, noStore } from "@/server/api";
import { requireOrg } from "@/server/authz/context";
import { listPrayer, type PrayerFilter } from "@/server/services/prayer";

/** GET /api/v1/orgs/:slug/prayer?filter= — prayer requests visible to the caller (identities redacted per visibility). */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const ctx = await requireOrg(slug);
    const f = new URL(req.url).searchParams.get("filter");
    const filter = (["open", "mine", "new", "answered", "all"].includes(f ?? "") ? f : "open") as PrayerFilter;
    return NextResponse.json({ data: await listPrayer(ctx, filter) }, { headers: noStore });
  } catch (e) {
    return apiError(e);
  }
}
