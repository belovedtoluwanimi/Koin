import "server-only";
import { and, count, desc, eq, exists, gt, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import { q } from "@/server/db/sql";
import type { Tx } from "@/server/db";
import { people, prayerAssignments, prayerLogs, prayerRequests, users } from "@/server/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { fireTrigger } from "./automation-engine";
import { recordActivity } from "./activity";
import { audit } from "./audit";
import { notify, teamWithPermission } from "./notifications";
import { assertTeamMember, findPersonOrThrow } from "./people";

/**
 * Prayer visibility rules (enforced in SQL everywhere: lists, search, reports):
 *  - prayer.manage           → every request, with identities
 *  - assignees               → requests assigned to them
 *  - prayer.view (team)      → team, anonymous and community requests
 *  - any team member         → community requests
 *  - private                 → only prayer.manage and assignees
 * Identity of anonymous requests is only returned to prayer.manage.
 */
export function prayerVisibility(ctx: Ctx): SQL {
  const base = and(eq(prayerRequests.organizationId, ctx.orgId), isNull(prayerRequests.deletedAt))!;
  if (ctx.can("prayer.manage")) return base;
  const conditions: SQL[] = [eq(prayerRequests.visibility, "community")];
  if (ctx.can("prayer.view")) conditions.push(inArray(prayerRequests.visibility, ["team", "anonymous"]));
  if (ctx.userId) {
    conditions.push(
      exists(
        sql`(select 1 from ${prayerAssignments} where ${q(prayerAssignments.requestId)} = ${q(prayerRequests.id)} and ${q(prayerAssignments.assigneeId)} = ${ctx.userId})`,
      ),
    );
  }
  return and(base, or(...conditions))!;
}

/** SQL expression: should identity columns be returned for this row? */
function showIdentity(ctx: Ctx): SQL<boolean> {
  return ctx.can("prayer.manage") ? sql<boolean>`true` : sql<boolean>`(${prayerRequests.visibility} <> 'anonymous')`;
}

function prayerColumns(ctx: Ctx) {
  const show = showIdentity(ctx);
  return {
    id: prayerRequests.id,
    body: prayerRequests.body,
    category: prayerRequests.category,
    urgency: prayerRequests.urgency,
    visibility: prayerRequests.visibility,
    status: prayerRequests.status,
    prayedCount: prayerRequests.prayedCount,
    answeredAt: prayerRequests.answeredAt,
    testimony: prayerRequests.testimony,
    createdAt: prayerRequests.createdAt,
    source: prayerRequests.source,
    personId: sql<string | null>`case when ${show} then ${prayerRequests.personId} end`,
    submitterName: sql<string | null>`case when ${show} then coalesce(nullif(trim(${people.firstName} || ' ' || ${people.lastName}), ''), ${prayerRequests.submitterName}) end`,
    submitterContact: sql<string | null>`case when ${show} then ${prayerRequests.submitterContact} end`,
    assignees: sql<string[]>`coalesce((select array_agg(u.name order by u.name) from ${prayerAssignments} pa join ${users} u on u.id = pa.assignee_id where pa.request_id = ${q(prayerRequests.id)}), '{}')`,
    assignedToMe: ctx.userId
      ? sql<boolean>`exists(select 1 from ${prayerAssignments} pa where pa.request_id = ${q(prayerRequests.id)} and pa.assignee_id = ${ctx.userId})`
      : sql<boolean>`false`,
    prayedByMe: ctx.userId
      ? sql<boolean>`exists(select 1 from ${prayerLogs} pl where pl.request_id = ${q(prayerRequests.id)} and pl.user_id = ${ctx.userId})`
      : sql<boolean>`false`,
  };
}

function canSeeAnyPrayer(ctx: Ctx) {
  // Everyone in the workspace can see community requests; this is the floor.
  return !!ctx.userId || ctx.can("prayer.manage");
}

export type PrayerFilter = "open" | "mine" | "new" | "answered" | "all";

export async function listPrayer(ctx: Ctx, filter: PrayerFilter = "open", limit = 100, personId?: string) {
  if (!canSeeAnyPrayer(ctx)) throw new ForbiddenError();
  return ctx.run((tx) =>
    tx
      .select(prayerColumns(ctx))
      .from(prayerRequests)
      .leftJoin(people, eq(people.id, prayerRequests.personId))
      .where(
        and(
          prayerVisibility(ctx),
          filter === "open" ? inArray(prayerRequests.status, ["new", "assigned", "praying", "follow_up"]) : undefined,
          filter === "new" ? eq(prayerRequests.status, "new") : undefined,
          filter === "answered" ? eq(prayerRequests.status, "answered") : undefined,
          // Filtering by person must not reveal anonymous requests' authors.
          personId ? and(eq(prayerRequests.personId, personId), ctx.can("prayer.manage") ? undefined : sql`${prayerRequests.visibility} <> 'anonymous'`) : undefined,
          filter === "mine" && ctx.userId
            ? exists(
                sql`(select 1 from ${prayerAssignments} where ${q(prayerAssignments.requestId)} = ${q(prayerRequests.id)} and ${q(prayerAssignments.assigneeId)} = ${ctx.userId})`,
              )
            : undefined,
        ),
      )
      .orderBy(sql`case when ${prayerRequests.urgency} = 'urgent' and ${prayerRequests.status} not in ('answered','closed') then 0 else 1 end`, desc(prayerRequests.createdAt))
      .limit(Math.min(limit, 200)),
  );
}

async function loadVisible(tx: Tx, ctx: Ctx, id: string) {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError("We couldn't find that prayer request.");
  const [row] = await tx
    .select({ ...prayerColumns(ctx), rawPersonId: prayerRequests.personId })
    .from(prayerRequests)
    .leftJoin(people, eq(people.id, prayerRequests.personId))
    .where(and(eq(prayerRequests.id, id), prayerVisibility(ctx)))
    .limit(1);
  if (!row) throw new NotFoundError("We couldn't find that prayer request.");
  return row;
}

export async function getPrayer(ctx: Ctx, id: string) {
  return ctx.run(async (tx) => {
    const { rawPersonId, ...row } = await loadVisible(tx, ctx, id);
    void rawPersonId;
    return row;
  });
}

export const prayerInput = z.object({
  body: z.string().trim().min(3, "Share a little about the request").max(4000),
  category: z.string().trim().max(40).default("general"),
  urgency: z.enum(["normal", "urgent"]).default("normal"),
  visibility: z.enum(["private", "team", "community", "anonymous"]).default("team"),
  personId: z.uuid().nullish(),
  submitterName: z.string().trim().max(120).nullish(),
  submitterContact: z.string().trim().max(200).nullish(),
  source: z.enum(["manual", "public_form", "qr", "event", "website", "whatsapp", "import"]).default("manual"),
});

export async function createPrayer(ctx: Ctx, raw: z.input<typeof prayerInput>, existingTx?: Tx) {
  ctx.require("prayer.create");
  const input = prayerInput.parse(raw);
  // Only people who can see private requests may file them as private on someone's behalf;
  // public submitters (system ctx) may always choose private.
  const exec = async (tx: Tx) => {
    if (input.personId) await findPersonOrThrow(tx, ctx.orgId, input.personId);
    const [r] = await tx
      .insert(prayerRequests)
      .values({ ...input, organizationId: ctx.orgId, createdById: ctx.userId })
      .returning();
    if (input.personId) {
      await recordActivity(tx, ctx, {
        personId: input.personId,
        type: "prayer",
        summary: "Prayer request submitted",
        // Only people who could see this request's content see it on timelines.
        permission: input.visibility === "private" || input.visibility === "anonymous" ? "prayer.manage" : "prayer.view",
        resourceType: "prayer_request",
        resourceId: r!.id,
      });
    }
    if (input.personId) await fireTrigger(ctx, tx, "prayer_created", { personId: input.personId }, `prayer:${r!.id}`);
    // Submitted from the website or a QR code: let the prayer leaders know. Never include the request
    // itself or who sent it, since the notification may be seen by people the request is private from.
    if (ctx.userId === null) {
      for (const userId of await teamWithPermission(tx, ctx.orgId, "prayer.manage")) {
        await notify(tx, ctx.orgId, {
          userId,
          type: "prayer.new",
          title: r!.urgency === "urgent" ? "New urgent prayer request" : "New prayer request",
          body: "Submitted through your church's prayer form. Open it to read and assign it.",
          href: `/prayer?focus=${r!.id}`,
        });
      }
    }
    return r!;
  };
  return existingTx ? exec(existingTx) : ctx.run(exec);
}

export async function assignPrayer(ctx: Ctx, id: string, userIds: string[]) {
  ctx.require("prayer.assign");
  const ids = [...new Set(userIds)].filter((u) => z.uuid().safeParse(u).success).slice(0, 20);
  if (ids.length === 0) throw new ValidationError("Choose at least one person to pray.");
  await ctx.run(async (tx) => {
    const r = await loadVisible(tx, ctx, id);
    for (const uid of ids) await assertTeamMember(tx, ctx.orgId, uid);
    await tx
      .insert(prayerAssignments)
      .values(ids.map((assigneeId) => ({ organizationId: ctx.orgId, requestId: r.id, assigneeId, assignedById: ctx.userId })))
      .onConflictDoNothing();
    if (r.status === "new") await tx.update(prayerRequests).set({ status: "assigned" }).where(eq(prayerRequests.id, r.id));
    for (const uid of ids) {
      if (uid === ctx.userId) continue;
      await notify(tx, ctx.orgId, {
        userId: uid,
        type: "prayer.assigned",
        title: r.urgency === "urgent" ? "Urgent prayer request assigned to you" : "A prayer request was assigned to you",
        href: `/prayer?focus=${r.id}`,
      });
    }
    await audit(tx, ctx, { action: "prayer.assigned", summary: `Assigned a prayer request to ${ids.length} team member(s)`, resourceType: "prayer_request", resourceId: r.id });
  });
}

/** Anyone who can see a request may record that they prayed. Once per person per day. */
export async function markPrayed(ctx: Ctx, id: string) {
  if (!ctx.userId) throw new ForbiddenError();
  await ctx.run(async (tx) => {
    const r = await loadVisible(tx, ctx, id);
    const [recent] = await tx
      .select({ n: count() })
      .from(prayerLogs)
      .where(and(eq(prayerLogs.requestId, r.id), eq(prayerLogs.userId, ctx.userId!), gt(prayerLogs.createdAt, new Date(Date.now() - 86400_000))));
    if ((recent?.n ?? 0) > 0) return;
    await tx.insert(prayerLogs).values({ organizationId: ctx.orgId, requestId: r.id, userId: ctx.userId });
    await tx
      .update(prayerRequests)
      .set({
        prayedCount: sql`${prayerRequests.prayedCount} + 1`,
        status: sql`case when ${prayerRequests.status} in ('new','assigned') then 'praying'::prayer_status else ${prayerRequests.status} end`,
      })
      .where(eq(prayerRequests.id, r.id));
  });
}

function canSteward(ctx: Ctx, r: { assignedToMe: boolean }) {
  return ctx.can("prayer.manage") || r.assignedToMe;
}

export async function setPrayerStatus(ctx: Ctx, id: string, status: "praying" | "follow_up" | "closed" | "assigned") {
  await ctx.run(async (tx) => {
    const r = await loadVisible(tx, ctx, id);
    if (!canSteward(ctx, r)) throw new ForbiddenError("Only assigned team members or prayer leaders can change this request.");
    await tx.update(prayerRequests).set({ status }).where(eq(prayerRequests.id, r.id));
  });
}

export async function markAnswered(ctx: Ctx, id: string, testimony: string) {
  await ctx.run(async (tx) => {
    const r = await loadVisible(tx, ctx, id);
    if (!canSteward(ctx, r)) throw new ForbiddenError("Only assigned team members or prayer leaders can mark a request answered.");
    await tx
      .update(prayerRequests)
      .set({ status: "answered", answeredAt: new Date(), testimony: testimony.trim().slice(0, 4000) || null })
      .where(eq(prayerRequests.id, r.id));
    if (r.rawPersonId) {
      await recordActivity(tx, ctx, {
        personId: r.rawPersonId,
        type: "prayer.answered",
        summary: "Prayer answered",
        permission: r.visibility === "private" || r.visibility === "anonymous" ? "prayer.manage" : "prayer.view",
        resourceType: "prayer_request",
        resourceId: r.id,
      });
    }
  });
}

export async function setPrayerVisibility(ctx: Ctx, id: string, visibility: "private" | "team" | "community" | "anonymous") {
  ctx.require("prayer.manage");
  await ctx.run(async (tx) => {
    const r = await loadVisible(tx, ctx, id);
    await tx.update(prayerRequests).set({ visibility }).where(eq(prayerRequests.id, r.id));
    await audit(tx, ctx, {
      action: "prayer.visibility",
      summary: `Changed a prayer request's visibility from ${r.visibility} to ${visibility}`,
      resourceType: "prayer_request",
      resourceId: r.id,
    });
  });
}

export async function prayerStats(ctx: Ctx, since: Date) {
  return ctx.run(async (tx) => {
    const visible = prayerVisibility(ctx);
    const rows = await tx
      .select({ status: prayerRequests.status, n: count() })
      .from(prayerRequests)
      .where(visible)
      .groupBy(prayerRequests.status);
    const [recent] = await tx.select({ n: count() }).from(prayerRequests).where(and(visible, gt(prayerRequests.createdAt, since)));
    const by = Object.fromEntries(rows.map((r) => [r.status, r.n])) as Record<string, number>;
    const [unassigned] = await tx
      .select({ n: count() })
      .from(prayerRequests)
      .where(and(visible, eq(prayerRequests.status, "new")));
    return {
      recent: recent?.n ?? 0,
      active: (by.new ?? 0) + (by.assigned ?? 0) + (by.praying ?? 0) + (by.follow_up ?? 0),
      answered: by.answered ?? 0,
      awaitingAssignment: unassigned?.n ?? 0,
    };
  });
}

