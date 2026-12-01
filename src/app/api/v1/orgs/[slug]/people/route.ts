import { NextResponse } from "next/server";
import { apiError, assertSameOrigin, noStore } from "@/server/api";
import { requireOrg } from "@/server/authz/context";
import { createPerson, listPeople } from "@/server/services/people";

/** GET /api/v1/orgs/:slug/people?q=&status=&page=&pageSize= — directory (people.view) */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const ctx = await requireOrg(slug, "people.view");
    const u = new URL(req.url);
    const r = await listPeople(ctx, {
      q: u.searchParams.get("q") ?? undefined,
      status: u.searchParams.get("status") ?? undefined,
      page: Number(u.searchParams.get("page")) || 1,
      pageSize: Number(u.searchParams.get("pageSize")) || 25,
    });
    return NextResponse.json(
      {
        data: r.rows.map((p) => ({ id: p.id, firstName: p.firstName, lastName: p.lastName, email: p.email, phone: p.phone, status: p.status, tags: p.tags })),
        page: r.page,
        pageSize: r.pageSize,
        total: r.total,
      },
      { headers: noStore },
    );
  } catch (e) {
    return apiError(e);
  }
}

/** POST /api/v1/orgs/:slug/people — create (people.create). Only whitelisted fields are accepted. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    assertSameOrigin(req);
    const { slug } = await params;
    const ctx = await requireOrg(slug, "people.create");
    const body = (await req.json()) as Record<string, unknown>;
    // organizationId, createdById, deletedAt etc. are never taken from input (mass-assignment safe).
    const p = await createPerson(ctx, {
      firstName: String(body.firstName ?? ""),
      lastName: String(body.lastName ?? ""),
      email: typeof body.email === "string" ? body.email : "",
      phone: typeof body.phone === "string" ? body.phone : "",
      status: (body.status as "visitor") ?? "visitor",
    });
    return NextResponse.json({ data: { id: p.id } }, { status: 201, headers: noStore });
  } catch (e) {
    return apiError(e);
  }
}
