import "server-only";
import { and, asc, eq, isNull, ne, or, sql, type Column } from "drizzle-orm";
import { monthDayKeys, nextOccurrence, yearsSince } from "@/lib/dates";
import { renderTemplate, toWhatsAppNumber, whatsAppLink } from "@/lib/phone";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { messageTemplates, organizationMemberships, people, rolePermissions, roles, scheduledJobs } from "@/server/db/schema";
import { churchCalendar } from "./calendar";
import { notify } from "./notifications";

export type Celebration = {
  personId: string;
  name: string;
  kind: "birthday" | "anniversary";
  /** The date being celebrated this year (YYYY-MM-DD). */
  date: string;
  /** Age turning / years married, when the year is known. */
  years: number | null;
  isToday: boolean;
  /** One-tap WhatsApp greeting, when the person has a usable phone number. */
  whatsapp: string | null;
};

const ANNIVERSARY_TEXT = "Happy wedding anniversary, {{first_name}}! Everyone at {{church_name}} is celebrating with you today.";

async function findCelebrations(tx: Tx, orgId: string, days: number): Promise<Celebration[]> {
  const cal = await churchCalendar(tx, orgId);
  const keys = monthDayKeys(cal.today, days);
  const inKeys = (col: Column) => sql`to_char(${col}, 'MM-DD') in (${sql.join(keys.map((k) => sql`${k}`), sql`, `)})`;
  const rows = await tx
    .select({
      id: people.id,
      firstName: people.firstName,
      lastName: people.lastName,
      preferredName: people.preferredName,
      phone: people.phone,
      dateOfBirth: people.dateOfBirth,
      weddingAnniversary: people.weddingAnniversary,
    })
    .from(people)
    .where(
      and(
        eq(people.organizationId, orgId),
        isNull(people.deletedAt),
        ne(people.status, "inactive"),
        or(inKeys(people.dateOfBirth), inKeys(people.weddingAnniversary)),
      ),
    )
    .orderBy(asc(people.firstName))
    .limit(500);
  const [tpl] = await tx
    .select({ body: messageTemplates.body })
    .from(messageTemplates)
    .where(and(eq(messageTemplates.organizationId, orgId), eq(messageTemplates.key, "birthday")))
    .limit(1);
  const birthdayText = tpl?.body ?? "Happy birthday, {{first_name}}! Everyone at {{church_name}} is celebrating you today.";
  const out: Celebration[] = [];
  for (const r of rows) {
    const first = r.preferredName || r.firstName;
    const vars = { first_name: first, last_name: r.lastName, church_name: cal.name };
    const wa = toWhatsAppNumber(r.phone, cal.country, cal.timezone);
    const add = (kind: Celebration["kind"], original: string | null, text: string) => {
      if (!original || !keys.includes(original.slice(5))) return;
      const date = nextOccurrence(original, cal.today);
      const years = Number(original.slice(0, 4)) > 1900 ? yearsSince(original, date) : null;
      out.push({
        personId: r.id,
        name: `${first} ${r.lastName}`.trim(),
        kind,
        date,
        years: years && years > 0 ? years : null,
        isToday: date === cal.today,
        whatsapp: wa ? whatsAppLink(wa, renderTemplate(text, vars)) : null,
      });
    };
    add("birthday", r.dateOfBirth, birthdayText);
    add("anniversary", r.weddingAnniversary, ANNIVERSARY_TEXT);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

/** Birthdays and wedding anniversaries from today through the next six days. */
export async function celebrationsThisWeek(ctx: Ctx) {
  ctx.require("people.view");
  return ctx.run((tx) => findCelebrations(tx, ctx.orgId, 7));
}

/** Owners and everyone whose role can see all pastoral care: the pastoral team. */
async function pastoralTeam(tx: Tx, orgId: string) {
  const rows = await tx
    .selectDistinct({ userId: organizationMemberships.userId })
    .from(organizationMemberships)
    .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
    .leftJoin(rolePermissions, and(eq(rolePermissions.roleId, roles.id), eq(rolePermissions.permissionKey, "care.view_all")))
    .where(
      and(
        eq(organizationMemberships.organizationId, orgId),
        eq(organizationMemberships.status, "active"),
        or(eq(roles.isOwner, true), sql`${rolePermissions.permissionKey} is not null`),
      ),
    )
    .limit(25);
  return rows.map((r) => r.userId);
}

/**
 * Daily automation (cron): tells the pastoral team whose birthday or wedding
 * anniversary it is today. Runs at most once per church per local day.
 */
export async function notifyTodaysCelebrations(ctx: Ctx) {
  return ctx.run(async (tx) => {
    const { today } = await churchCalendar(tx, ctx.orgId);
    const [done] = await tx
      .select({ id: scheduledJobs.id })
      .from(scheduledJobs)
      .where(
        and(
          eq(scheduledJobs.organizationId, ctx.orgId),
          eq(scheduledJobs.kind, "celebrations_digest"),
          sql`${scheduledJobs.payload}->>'date' = ${today}`,
        ),
      )
      .limit(1);
    if (done) return 0;
    const list = (await findCelebrations(tx, ctx.orgId, 1)).filter((c) => c.isToday);
    // Marker row (already "done") so repeated cron runs on the same day stay quiet.
    await tx
      .insert(scheduledJobs)
      .values({ organizationId: ctx.orgId, kind: "celebrations_digest", payload: { date: today, count: list.length }, runAt: new Date(), status: "done" });
    if (list.length === 0) return 0;
    const describe = (c: Celebration) => `${c.name} (${c.kind === "birthday" ? "birthday" : "wedding anniversary"})`;
    const title =
      list.length === 1
        ? `It's ${list[0]!.name}'s ${list[0]!.kind === "birthday" ? "birthday" : "wedding anniversary"} today`
        : `${list.length} birthdays & anniversaries today`;
    const body = `${list.slice(0, 8).map(describe).join(", ")}${list.length > 8 ? ` and ${list.length - 8} more` : ""}. Send a greeting from the overview page.`;
    for (const userId of await pastoralTeam(tx, ctx.orgId)) {
      await notify(tx, ctx.orgId, { userId, type: "celebrations.today", title, body, href: "#celebrations" });
    }
    return list.length;
  });
}
