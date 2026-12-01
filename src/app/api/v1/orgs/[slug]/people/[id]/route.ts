import { NextResponse } from "next/server";
import { apiError, noStore } from "@/server/api";
import { requireOrg } from "@/server/authz/context";
import { getPersonProfile } from "@/server/services/people";

/** GET /api/v1/orgs/:slug/people/:id — one person (people.view). 404 for other churches' ids. */
export async function GET(_: Request, { params }: { params: Promise<{ slug: string; id: string }> }) {
  try {
    const { slug, id } = await params;
    const ctx = await requireOrg(slug, "people.view");
    const { person, groups, leader, lastSeen } = await getPersonProfile(ctx, id);
    return NextResponse.json(
      {
        data: {
          id: person.id,
          firstName: person.firstName,
          lastName: person.lastName,
          email: person.email,
          phone: person.phone,
          status: person.status,
          firstVisitAt: person.firstVisitAt,
          joinedAt: person.joinedAt,
          tags: person.tags,
          groups,
          leader,
          lastSeen,
        },
      },
      { headers: noStore },
    );
  } catch (e) {
    return apiError(e);
  }
}
