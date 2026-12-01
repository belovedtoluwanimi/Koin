import { NextResponse } from "next/server";
import { apiError, noStore } from "@/server/api";
import { requireOrg } from "@/server/authz/context";
import { getCase } from "@/server/services/care";

/** GET /api/v1/orgs/:slug/care/:id — a care case. Private notes only with care.private_notes. */
export async function GET(_: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  try {
    const { slug, id } = await params;
    const ctx = await requireOrg(slug);
    return NextResponse.json({ data: await getCase(ctx, id) }, { headers: noStore });
  } catch (e) {
    return apiError(e);
  }
}
