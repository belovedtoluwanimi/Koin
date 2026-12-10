import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_TEMPLATES } from "@/lib/constants";
import { formatDayMonth } from "@/lib/dates";
import { renderTemplate } from "@/lib/phone";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import {
  absenceReviews,
  attendance,
  followUps,
  groupMembers,
  groups,
  messageTemplates,
  messages,
  organizationMemberships,
  organizationSettings,
  people,
  roles,
  users,
} from "@/server/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { recordActivity } from "./activity";
import { fireTrigger } from "./automation-engine";
import { churchCalendar } from "./calendar";
import { sendMessage } from "./messaging";
import { notify } from "./notifications";
import { assertTeamMember } from "./people";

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

/* ─────────────────────────── Absence reviews ─────────────────────────── */

const reviewId = z.uuid();

/**
 * Who should reach out: the leader of a group they're in (house fellowships
 * first), else their assigned leader, else whoever followed them up, else a
 * pastor. Only active team members count.
 */
export async function chooseReviewer(tx: Tx, orgId: string, personId: string): Promise<{ userId: string | null; because: string | null }> {
  const active = (col: SQL) =>
    sql`exists (select 1 from ${organizationMemberships} m where m.organization_id = ${orgId} and m.user_id = ${col} and m.status = 'active')`;
  const [group] = await tx
    .select({ userId: groups.leaderId })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.personId, personId), eq(groups.organizationId, orgId), isNotNull(groups.leaderId), active(sql`${groups.leaderId}`)))
    .orderBy(sql`${groups.kind} = 'house_fellowship' desc`, asc(groups.name))
    .limit(1);
  if (group?.userId) return { userId: group.userId, because: "group" };
  const [leader] = await tx
    .select({ userId: people.assignedLeaderId })
    .from(people)
    .where(and(eq(people.id, personId), isNotNull(people.assignedLeaderId), active(sql`${people.assignedLeaderId}`)));
  if (leader?.userId) return { userId: leader.userId, because: "leader" };
  const [fu] = await tx
    .select({ userId: followUps.assignedToId })
    .from(followUps)
    .where(and(eq(followUps.personId, personId), eq(followUps.organizationId, orgId), isNotNull(followUps.assignedToId), active(sql`${followUps.assignedToId}`)))
    .orderBy(desc(followUps.createdAt))
    .limit(1);
  if (fu?.userId) return { userId: fu.userId, because: "follow_up" };
  const [pastor] = await tx
    .select({ userId: organizationMemberships.userId })
    .from(organizationMemberships)
    .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
    .where(and(eq(organizationMemberships.organizationId, orgId), eq(organizationMemberships.status, "active"), eq(roles.systemKey, "pastor")))
    .orderBy(asc(organizationMemberships.createdAt))
    .limit(1);
  if (pastor?.userId) return { userId: pastor.userId, because: "pastor" };
  return { userId: null, because: null };
}

/**
 * Daily (safe to repeat): opens one review for each person newly absent, and
 * resolves open reviews for people who have since come back. Never opens a
 * second review for the same absence.
 */
export async function scanAbsences(ctx: Ctx) {
  return ctx.run(async (tx) => {
    // People who came back: resolved, with the day they returned.
    const returned = await tx.execute<{ id: string; person_id: string; back: string }>(sql`
      update ${absenceReviews} r set status = 'resolved', outcome = 'Came back on ' || to_char(b.back, 'FMDD Mon YYYY'), resolved_at = now(), resolved_by_id = null
      from (
        select r2.id, min(a.date) as back from ${absenceReviews} r2
        join ${attendance} a on a.person_id = r2.person_id and a.organization_id = r2.organization_id and a.date > r2.last_seen
        where r2.organization_id = ${ctx.orgId} and r2.status in ('open', 'reached_out')
        group by r2.id
      ) b
      where r.id = b.id
      returning r.id, r.person_id, to_char(b.back, 'YYYY-MM-DD') as back`);
    for (const r of returned) {
      await recordActivity(tx, ctx, {
        personId: r.person_id,
        type: "absence.resolved",
        summary: "Absence review resolved — they came back",
        permission: "people.view",
        resourceType: "absence_review",
        resourceId: r.id,
      });
    }

    const { people: absent } = await findAbsentPeople(ctx, tx, 500);
    const opened: { personId: string; name: string; userId: string | null }[] = [];
    for (const p of absent) {
      if (!p.lastSeen) continue;
      const who = await chooseReviewer(tx, ctx.orgId, p.id);
      const [row] = await tx
        .insert(absenceReviews)
        .values({ organizationId: ctx.orgId, personId: p.id, lastSeen: p.lastSeen, assignedToId: who.userId, assignedBecause: who.because })
        .onConflictDoNothing()
        .returning({ id: absenceReviews.id });
      if (!row) continue;
      opened.push({ personId: p.id, name: `${p.firstName} ${p.lastName}`.trim(), userId: who.userId });
      await fireTrigger(ctx, tx, "absence_review_opened", { personId: p.id, assigneeId: who.userId }, `absence:${row.id}`);
      await recordActivity(tx, ctx, {
        personId: p.id,
        type: "absence.opened",
        summary: `Not seen since ${formatDayMonth(p.lastSeen)} — added to absence reviews`,
        permission: "people.view",
        resourceType: "absence_review",
        resourceId: row.id,
      });
    }
    // One notification per reviewer, however many people.
    const byUser = new Map<string, string[]>();
    for (const o of opened) if (o.userId) byUser.set(o.userId, [...(byUser.get(o.userId) ?? []), o.name]);
    for (const [userId, names] of byUser) {
      await notify(tx, ctx.orgId, {
        userId,
        type: "absence.review",
        title: names.length === 1 ? `${names[0]} hasn't been seen lately` : `${names.length} people you look after haven't been seen lately`,
        body: "A friendly message may be welcome. KOIN has drafted one for you to check.",
        href: "/people/absent",
      });
    }
    return { opened: opened.length, returned: returned.length };
  });
}

export type ReviewScope = "mine" | "all" | "unassigned" | "closed";

/** Reviews someone may see: their own; leaders who edit people see all. */
export async function listAbsenceReviews(ctx: Ctx, scope: ReviewScope = "mine") {
  if (scope !== "mine") ctx.require("people.edit");
  return ctx.run(async (tx) => {
    const rows = await tx
      .select({
        id: absenceReviews.id,
        status: absenceReviews.status,
        lastSeen: absenceReviews.lastSeen,
        outcome: absenceReviews.outcome,
        assignedToId: absenceReviews.assignedToId,
        assignedBecause: absenceReviews.assignedBecause,
        assigneeName: users.name,
        resolvedAt: absenceReviews.resolvedAt,
        createdAt: absenceReviews.createdAt,
        messageId: absenceReviews.messageId,
        messageStatus: messages.status,
        messageReason: messages.statusReason,
        personId: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        preferredName: people.preferredName,
        phone: people.phone,
        email: people.email,
        whatsappOptIn: people.whatsappOptIn,
        whatsappOptOutAt: people.whatsappOptOutAt,
        emailOptOutAt: people.emailOptOutAt,
        groupName: sql<string | null>`(select g.name from ${groupMembers} gm join ${groups} g on g.id = gm.group_id where gm.person_id = ${people.id} order by g.kind = 'house_fellowship' desc, g.name limit 1)`,
      })
      .from(absenceReviews)
      .innerJoin(people, eq(people.id, absenceReviews.personId))
      .leftJoin(users, eq(users.id, absenceReviews.assignedToId))
      .leftJoin(messages, eq(messages.id, absenceReviews.messageId))
      .where(
        and(
          eq(absenceReviews.organizationId, ctx.orgId),
          isNull(people.deletedAt),
          scope === "closed" ? inArray(absenceReviews.status, ["resolved", "dismissed"]) : inArray(absenceReviews.status, ["open", "reached_out"]),
          scope === "mine" ? eq(absenceReviews.assignedToId, ctx.userId ?? sql`null`) : undefined,
          scope === "unassigned" ? isNull(absenceReviews.assignedToId) : undefined,
        ),
      )
      .orderBy(scope === "closed" ? desc(absenceReviews.resolvedAt) : asc(absenceReviews.lastSeen))
      .limit(200);
    const [tpl] = await tx
      .select({ body: messageTemplates.body })
      .from(messageTemplates)
      .where(and(eq(messageTemplates.organizationId, ctx.orgId), eq(messageTemplates.key, "missed_you")));
    const { name: churchName } = await churchCalendar(tx, ctx.orgId);
    const template = tpl?.body ?? DEFAULT_TEMPLATES.find((t) => t.key === "missed_you")!.body;
    return rows.map((r) => ({
      ...r,
      draft: renderTemplate(template, { first_name: r.preferredName || r.firstName, last_name: r.lastName, church_name: churchName }),
    }));
  });
}

async function loadReview(ctx: Ctx, tx: Tx, id: string) {
  if (!reviewId.safeParse(id).success) throw new NotFoundError("We couldn't find that absence review.");
  const [r] = await tx.select().from(absenceReviews).where(and(eq(absenceReviews.id, id), eq(absenceReviews.organizationId, ctx.orgId)));
  if (!r) throw new NotFoundError("We couldn't find that absence review.");
  if (r.assignedToId !== ctx.userId && !ctx.can("people.edit")) {
    throw new ForbiddenError("This review is with someone else. Ask a pastor or follow-up leader to reassign it.");
  }
  return r;
}

/**
 * Sends the message a leader approved (after editing the draft). Sent once:
 * a review that already has a message can't send another. Consent rules
 * apply, so someone who hasn't agreed gets nothing and the reason is shown.
 */
export async function sendAbsenceMessage(ctx: Ctx, id: string, input: { body: string; channel: "whatsapp" | "email" }) {
  ctx.require("messages.send");
  return ctx.run(async (tx) => {
    const r = await loadReview(ctx, tx, id);
    if (r.status === "resolved" || r.status === "dismissed") throw new ValidationError("This review is already closed.");
    if (r.messageId) throw new ValidationError("A message has already been sent for this review.");
    // loadReview has checked this review is theirs (or they can edit people), so they may reach this person.
    const msg = await sendMessage(ctx, { personId: r.personId, channel: input.channel, body: input.body }, tx, { personChecked: true });
    // Not sendable (no consent, or the channel isn't connected): undo everything and say why.
    if (msg.status === "not_sent") throw new ValidationError(msg.statusReason ?? "This message couldn't be sent.");
    await tx.update(absenceReviews).set({ status: "reached_out", messageId: msg.id }).where(eq(absenceReviews.id, r.id));
    return { personId: r.personId };
  });
}

/** Records reaching out another way, or closes the review with a note. */
export async function updateAbsenceReview(ctx: Ctx, id: string, input: { status: "reached_out" | "resolved" | "dismissed"; outcome?: string | null }) {
  return ctx.run(async (tx) => {
    const r = await loadReview(ctx, tx, id);
    if (r.status === "resolved" || r.status === "dismissed") throw new ValidationError("This review is already closed.");
    const outcome = input.outcome?.trim().slice(0, 500) || r.outcome;
    const closing = input.status !== "reached_out";
    await tx
      .update(absenceReviews)
      .set({ status: input.status, outcome, ...(closing ? { resolvedAt: new Date(), resolvedById: ctx.userId } : {}) })
      .where(eq(absenceReviews.id, r.id));
    const what = { reached_out: "Reached out", resolved: "Absence review resolved", dismissed: "Absence review dismissed" }[input.status];
    await recordActivity(tx, ctx, {
      personId: r.personId,
      type: `absence.${input.status}`,
      summary: `${what}${outcome ? ` — ${outcome}` : ""}`,
      permission: "people.view",
      resourceType: "absence_review",
      resourceId: r.id,
    });
    return { personId: r.personId };
  });
}

/** Gives reviews to someone (bulk). For leaders who edit people. */
export async function assignAbsenceReviews(ctx: Ctx, ids: string[], userId: string) {
  ctx.require("people.edit");
  const valid = ids.filter((i) => reviewId.safeParse(i).success).slice(0, 200);
  if (valid.length === 0) throw new ValidationError("Choose at least one person.");
  return ctx.run(async (tx) => {
    await assertTeamMember(tx, ctx.orgId, userId);
    const rows = await tx
      .update(absenceReviews)
      .set({ assignedToId: userId, assignedBecause: "assigned" })
      .where(and(eq(absenceReviews.organizationId, ctx.orgId), inArray(absenceReviews.id, valid), inArray(absenceReviews.status, ["open", "reached_out"])))
      .returning({ id: absenceReviews.id });
    if (rows.length && userId !== ctx.userId) {
      await notify(tx, ctx.orgId, {
        userId,
        type: "absence.review",
        title: rows.length === 1 ? "Someone who hasn't been seen lately is yours to reach" : `${rows.length} people who haven't been seen lately are yours to reach`,
        href: "/people/absent",
      });
    }
    return rows.length;
  });
}

/** Leaders can run the scan on demand ("Check now"). */
export async function scanAbsencesNow(ctx: Ctx) {
  ctx.require("people.edit");
  return scanAbsences(ctx);
}
