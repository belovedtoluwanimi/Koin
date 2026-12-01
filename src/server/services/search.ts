import "server-only";
import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import type { Ctx } from "@/server/authz/context";
import { careCases, discipleshipPathways, followUps, groups, messages, people, prayerRequests } from "@/server/db/schema";
import { careVisibility } from "./care";
import { groupVisibility } from "./groups";
import { personSearchCondition } from "./people";
import { prayerVisibility } from "./prayer";

export type SearchResult = { type: string; id: string; title: string; subtitle: string; href: string };

const escapeLike = (s: string) => s.replace(/[%_\\]/g, (m) => `\\${m}`);

/**
 * Global search. Each module is searched only if the viewer can access it,
 * and always through that module's own visibility rule — a record that
 * wouldn't appear in its list never appears here either.
 * Care cases match on title only; pastoral notes are never searched.
 */
export async function searchAll(ctx: Ctx, rawQuery: string): Promise<SearchResult[]> {
  const q = rawQuery.trim().slice(0, 80);
  if (q.length < 2) return [];
  const like = `%${escapeLike(q.toLowerCase())}%`;
  return ctx.run(async (tx) => {
    const out: SearchResult[] = [];

    if (ctx.can("people.view")) {
      const rows = await tx
        .select({ id: people.id, firstName: people.firstName, lastName: people.lastName, status: people.status, phone: people.phone })
        .from(people)
        .where(and(eq(people.organizationId, ctx.orgId), isNull(people.deletedAt), personSearchCondition(q)))
        .orderBy(people.firstName)
        .limit(6);
      for (const r of rows)
        out.push({ type: "Person", id: r.id, title: `${r.firstName} ${r.lastName}`.trim(), subtitle: r.status, href: `/people/${r.id}` });
    } else if (ctx.can("followup.view")) {
      // Follow-up teams without directory access can still find visitors on their journey.
      const rows = await tx
        .select({ id: people.id, firstName: people.firstName, lastName: people.lastName })
        .from(followUps)
        .innerJoin(people, eq(people.id, followUps.personId))
        .where(and(eq(followUps.organizationId, ctx.orgId), isNull(people.deletedAt), personSearchCondition(q)))
        .limit(6);
      for (const r of rows)
        out.push({ type: "Visitor", id: r.id, title: `${r.firstName} ${r.lastName}`.trim(), subtitle: "Follow-up", href: `/follow-up?q=${encodeURIComponent(r.firstName)}` });
    }

    const careV = careVisibility(ctx);
    if (careV) {
      const rows = await tx
        .select({ id: careCases.id, title: careCases.title, firstName: people.firstName, lastName: people.lastName, status: careCases.status })
        .from(careCases)
        .innerJoin(people, eq(people.id, careCases.personId))
        .where(
          and(
            careV,
            isNull(careCases.deletedAt),
            or(sql`lower(${careCases.title}) like ${like}`, sql`lower(${people.firstName} || ' ' || ${people.lastName}) like ${like}`),
          ),
        )
        .orderBy(desc(careCases.updatedAt))
        .limit(5);
      for (const r of rows)
        out.push({ type: "Care case", id: r.id, title: r.title, subtitle: `${r.firstName} ${r.lastName}`.trim(), href: `/care/${r.id}` });
    }

    {
      const rows = await tx
        .select({ id: prayerRequests.id, body: prayerRequests.body, category: prayerRequests.category })
        .from(prayerRequests)
        .where(and(prayerVisibility(ctx), ilike(prayerRequests.body, like)))
        .orderBy(desc(prayerRequests.createdAt))
        .limit(5);
      for (const r of rows)
        out.push({ type: "Prayer", id: r.id, title: r.body.slice(0, 80), subtitle: r.category, href: `/prayer?focus=${r.id}` });
    }

    const gv = groupVisibility(ctx);
    if (gv) {
      const rows = await tx
        .select({ id: groups.id, name: groups.name, category: groups.category })
        .from(groups)
        .where(and(gv, sql`lower(${groups.name}) like ${like}`))
        .limit(5);
      for (const r of rows) out.push({ type: "Group", id: r.id, title: r.name, subtitle: r.category ?? "Group", href: `/groups/${r.id}` });
    }

    if (ctx.can("discipleship.view")) {
      const rows = await tx
        .select({ id: discipleshipPathways.id, name: discipleshipPathways.name })
        .from(discipleshipPathways)
        .where(and(eq(discipleshipPathways.organizationId, ctx.orgId), sql`lower(${discipleshipPathways.name}) like ${like}`))
        .limit(4);
      for (const r of rows) out.push({ type: "Pathway", id: r.id, title: r.name, subtitle: "Discipleship", href: `/discipleship/${r.id}` });
    }

    if (ctx.can("messages.view")) {
      const rows = await tx
        .select({ id: messages.id, body: messages.body, firstName: people.firstName, lastName: people.lastName })
        .from(messages)
        .leftJoin(people, eq(people.id, messages.personId))
        .where(and(eq(messages.organizationId, ctx.orgId), ilike(messages.body, like)))
        .orderBy(desc(messages.createdAt))
        .limit(4);
      for (const r of rows)
        out.push({
          type: "Message",
          id: r.id,
          title: r.body.slice(0, 80),
          subtitle: `${r.firstName ?? ""} ${r.lastName ?? ""}`.trim() || "Message",
          href: `/messages?q=${encodeURIComponent(q)}`,
        });
    }
    return out;
  });
}
