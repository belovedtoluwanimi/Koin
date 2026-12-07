import "server-only";
import { eq, sql } from "drizzle-orm";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { organizationSettings } from "@/server/db/schema";
import { churchCalendar } from "./calendar";

export type AbsentPerson = { id: string; firstName: string; lastName: string; phone: string | null; status: string; lastSeen: string | null };

/** How far back "usually comes" looks, before the recent weeks. */
const REGULAR_WINDOW_DAYS = 91;

/**
 * KOIN's one rule for "we haven't seen them lately", used everywhere absence
 * shows (Overview, People, Attendance).
 *
 * Someone is absent when they are a member or regular, they came on at least
 * N different days (a service, group meeting or event) in the 13 weeks before
 * the last N weeks, and they haven't been seen at anything in those last N
 * weeks. N is the church's "absence threshold" (default 3).
 *
 * Nobody is flagged unless the church has been recording attendance in those
 * weeks (on at least N - 1 days), so a church that stops taking roll-call
 * doesn't suddenly see everyone as absent. Dates are the church's own days.
 */
export async function findAbsentPeople(ctx: Ctx, tx: Tx, limit = 200) {
  const [settings] = await tx
    .select({ weeks: organizationSettings.absenceThresholdWeeks })
    .from(organizationSettings)
    .where(eq(organizationSettings.organizationId, ctx.orgId));
  const weeks = Math.max(1, settings?.weeks ?? 3);
  const { today } = await churchCalendar(tx, ctx.orgId);
  const recentFrom = sql`(${today}::date - ${weeks * 7 - 1}::int)`;
  const regularFrom = sql`(${today}::date - ${weeks * 7 - 1 + REGULAR_WINDOW_DAYS}::int)`;

  const [recorded] = await tx.execute<{ n: number }>(sql`
    select count(distinct a.date)::int as n from attendance a
    where a.organization_id = ${ctx.orgId} and a.date >= ${recentFrom} and a.date <= ${today}::date`);
  const recordedDays = Number(recorded?.n ?? 0);
  if (recordedDays < Math.max(1, weeks - 1)) return { weeks, people: [] as AbsentPerson[], enoughRecords: false };

  const rows = await tx.execute<{ id: string; first_name: string; last_name: string; phone: string | null; status: string; last_seen: string | null }>(sql`
    select p.id, p.first_name, p.last_name, p.phone, p.status, to_char(max(a.date), 'YYYY-MM-DD') as last_seen
    from people p
    join attendance a on a.person_id = p.id and a.organization_id = p.organization_id
    where p.organization_id = ${ctx.orgId} and p.deleted_at is null and p.status in ('member', 'regular')
      and a.date >= ${regularFrom} and a.date <= ${today}::date
    group by p.id
    having count(distinct a.date) filter (where a.date < ${recentFrom}) >= ${weeks}
       and count(*) filter (where a.date >= ${recentFrom}) = 0
    order by max(a.date) desc, p.first_name
    limit ${limit}`);
  return {
    weeks,
    enoughRecords: true,
    people: rows.map((r): AbsentPerson => ({ id: r.id, firstName: r.first_name, lastName: r.last_name, phone: r.phone, status: r.status, lastSeen: r.last_seen })),
  };
}

/** The absence list for the People and Attendance pages. */
export async function listAbsentPeople(ctx: Ctx, limit = 200) {
  ctx.require("people.view");
  return ctx.run((tx) => findAbsentPeople(ctx, tx, limit));
}
