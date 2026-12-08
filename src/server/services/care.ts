import "server-only";
import { and, asc, count, desc, eq, inArray, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import { careAppointments, careCases, careNotes, people, users } from "@/server/db/schema";
import { q } from "@/server/db/sql";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { fireTrigger } from "./automation-engine";
import { recordActivity } from "./activity";
import { audit } from "./audit";
import { notify } from "./notifications";
import { assertTeamMember, displayName, findPersonOrThrow } from "./people";

/**
 * Which cases the viewer may see:
 *  - care.view_all → every case
 *  - care.view     → cases assigned or escalated to them, or with an appointment they counsel
 * Returned as SQL so lists, search, reports and the attention engine all
 * share exactly the same rule.
 */
export function careVisibility(ctx: Ctx): SQL | undefined {
  if (ctx.can("care.view_all")) return eq(careCases.organizationId, ctx.orgId);
  if (ctx.can("care.view") && ctx.userId) {
    return and(
      eq(careCases.organizationId, ctx.orgId),
      or(
        eq(careCases.assignedToId, ctx.userId),
        eq(careCases.escalatedToId, ctx.userId),
        // A counsellor sees the cases they have (not cancelled) appointments on.
        sql`exists (select 1 from ${careAppointments} ca where ca.case_id = ${q(careCases.id)} and ca.counsellor_id = ${ctx.userId} and ca.status <> 'cancelled')`,
      ),
    );
  }
  return undefined;
}

function requireCareAccess(ctx: Ctx): SQL {
  const v = careVisibility(ctx);
  if (!v) throw new ForbiddenError();
  return v;
}

const caseInput = z.object({
  personId: z.uuid(),
  title: z.string().trim().min(2, "Describe the need in a few words").max(140),
  category: z.enum(["family", "health", "grief", "financial", "spiritual", "relationship", "crisis", "other"]),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  assignedToId: z.uuid().nullish(),
  nextAction: z.string().trim().max(200).nullish(),
  nextActionAt: z.coerce.date().nullish(),
  note: z.string().trim().max(5000).nullish(),
  notePrivate: z.boolean().default(true),
});

async function loadCase(tx: Tx, ctx: Ctx, id: string) {
  if (!z.uuid().safeParse(id).success) throw new NotFoundError("We couldn't find that care case.");
  const [c] = await tx
    .select()
    .from(careCases)
    .where(and(eq(careCases.id, id), isNull(careCases.deletedAt), requireCareAccess(ctx)))
    .limit(1);
  if (!c) throw new NotFoundError("We couldn't find that care case.");
  return c;
}

export async function listCases(ctx: Ctx, opts: { status?: "active" | "resolved" | "all"; mine?: boolean; personId?: string } = {}) {
  const visibility = requireCareAccess(ctx);
  const status = opts.status ?? "active";
  return ctx.run((tx) =>
    tx
      .select({
        id: careCases.id,
        title: careCases.title,
        category: careCases.category,
        priority: careCases.priority,
        status: careCases.status,
        nextAction: careCases.nextAction,
        nextActionAt: careCases.nextActionAt,
        updatedAt: careCases.updatedAt,
        createdAt: careCases.createdAt,
        escalatedAt: careCases.escalatedAt,
        personId: people.id,
        firstName: people.firstName,
        lastName: people.lastName,
        assignedToId: careCases.assignedToId,
        assigneeName: users.name,
      })
      .from(careCases)
      .innerJoin(people, eq(people.id, careCases.personId))
      .leftJoin(users, eq(users.id, careCases.assignedToId))
      .where(
        and(
          visibility,
          isNull(careCases.deletedAt),
          status === "active" ? ne(careCases.status, "resolved") : status === "resolved" ? eq(careCases.status, "resolved") : undefined,
          opts.mine && ctx.userId ? eq(careCases.assignedToId, ctx.userId) : undefined,
          opts.personId ? eq(careCases.personId, opts.personId) : undefined,
        ),
      )
      .orderBy(
        sql`case ${careCases.priority} when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end`,
        asc(careCases.nextActionAt),
        desc(careCases.updatedAt),
      )
      .limit(200),
  );
}

export async function getCase(ctx: Ctx, id: string) {
  requireCareAccess(ctx);
  return ctx.run(async (tx) => {
    const c = await loadCase(tx, ctx, id);
    const person = await findPersonOrThrow(tx, ctx.orgId, c.personId);
    const canPrivate = ctx.can("care.private_notes");
    const notes = await tx
      .select({
        id: careNotes.id,
        body: careNotes.body,
        isPrivate: careNotes.isPrivate,
        createdAt: careNotes.createdAt,
        authorName: users.name,
      })
      .from(careNotes)
      .leftJoin(users, eq(users.id, careNotes.authorId))
      .where(
        and(
          eq(careNotes.caseId, c.id),
          eq(careNotes.organizationId, ctx.orgId),
          // Private notes are excluded in SQL for viewers without the permission.
          canPrivate ? undefined : eq(careNotes.isPrivate, false),
        ),
      )
      .orderBy(desc(careNotes.createdAt));
    const hiddenPrivate = canPrivate
      ? 0
      : ((
          await tx
            .select({ n: count() })
            .from(careNotes)
            .where(and(eq(careNotes.caseId, c.id), eq(careNotes.isPrivate, true)))
        )[0]?.n ?? 0);
    const people_ = await tx
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(inArray(users.id, [c.assignedToId, c.escalatedToId, c.openedById].filter(Boolean) as string[]));
    const nameOf = (uid: string | null) => people_.find((u) => u.id === uid)?.name ?? null;
    if (canPrivate && notes.some((n) => n.isPrivate)) {
      await audit(tx, ctx, {
        action: "care.private_notes.viewed",
        summary: `Viewed private pastoral notes on a care case for ${displayName(person)}`,
        resourceType: "care_case",
        resourceId: c.id,
      });
    }
    return {
      case: { ...c, assigneeName: nameOf(c.assignedToId), escalatedToName: nameOf(c.escalatedToId), openedByName: nameOf(c.openedById) },
      person: { id: person.id, name: displayName(person), firstName: person.preferredName || person.firstName, phone: person.phone, email: person.email },
      notes,
      hiddenPrivateNotes: hiddenPrivate,
      canPrivate,
    };
  });
}

export async function createCase(ctx: Ctx, raw: z.input<typeof caseInput>) {
  ctx.require("care.create");
  const input = caseInput.parse(raw);
  if (input.assignedToId && input.assignedToId !== ctx.userId) ctx.require("care.assign");
  if (input.note && input.notePrivate) ctx.require("care.private_notes");
  return ctx.run(async (tx) => {
    const person = await findPersonOrThrow(tx, ctx.orgId, input.personId);
    // Whoever opens a case without care.assign owns it, so they can keep seeing it.
    const assignee = input.assignedToId ?? (ctx.can("care.view_all") ? null : ctx.userId);
    await assertTeamMember(tx, ctx.orgId, assignee);
    const [c] = await tx
      .insert(careCases)
      .values({
        organizationId: ctx.orgId,
        personId: person.id,
        title: input.title,
        category: input.category,
        priority: input.priority,
        status: assignee ? "assigned" : "open",
        assignedToId: assignee,
        nextAction: input.nextAction,
        nextActionAt: input.nextActionAt,
        openedById: ctx.userId,
      })
      .returning();
    if (input.note) {
      await tx.insert(careNotes).values({
        organizationId: ctx.orgId,
        caseId: c!.id,
        authorId: ctx.userId,
        body: input.note,
        isPrivate: input.notePrivate,
      });
    }
    await recordActivity(tx, ctx, {
      personId: person.id,
      type: "care.opened",
      summary: "Care case opened",
      permission: "care.view_all",
      resourceType: "care_case",
      resourceId: c!.id,
    });
    await fireTrigger(ctx, tx, "care_created", { personId: person.id, assigneeId: assignee }, `care:${c!.id}`);
    await audit(tx, ctx, { action: "care.created", summary: `Opened a care case for ${displayName(person)}`, resourceType: "care_case", resourceId: c!.id });
    if (assignee && assignee !== ctx.userId) {
      await notify(tx, ctx.orgId, {
        userId: assignee,
        type: "care.assigned",
        title: `Care case assigned: ${displayName(person)}`,
        body: input.priority === "urgent" ? "Marked urgent." : undefined,
        href: `/care/${c!.id}`,
      });
    }
    return c!;
  });
}

const updateInput = z.object({
  status: z.enum(["open", "assigned", "in_progress", "waiting", "reopened"]).optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
  category: z.enum(["family", "health", "grief", "financial", "spiritual", "relationship", "crisis", "other"]).optional(),
  nextAction: z.string().trim().max(200).nullish(),
  nextActionAt: z.coerce.date().nullish(),
});

export async function updateCase(ctx: Ctx, id: string, raw: z.input<typeof updateInput>) {
  ctx.require("care.edit");
  const input = updateInput.parse(raw);
  await ctx.run(async (tx) => {
    const c = await loadCase(tx, ctx, id);
    await tx.update(careCases).set(input).where(eq(careCases.id, c.id));
    if (input.status && input.status !== c.status) {
      await recordActivity(tx, ctx, {
        personId: c.personId,
        type: "care.status",
        summary: `Care case marked ${input.status.replace("_", " ")}`,
        permission: "care.view_all",
        resourceType: "care_case",
        resourceId: c.id,
      });
    }
  });
}

export async function assignCase(ctx: Ctx, id: string, userId: string) {
  ctx.require("care.assign");
  await ctx.run(async (tx) => {
    const c = await loadCase(tx, ctx, id);
    await assertTeamMember(tx, ctx.orgId, userId);
    await tx
      .update(careCases)
      .set({ assignedToId: userId, status: c.status === "open" ? "assigned" : c.status })
      .where(eq(careCases.id, c.id));
    const person = await findPersonOrThrow(tx, ctx.orgId, c.personId);
    await notify(tx, ctx.orgId, {
      userId,
      type: "care.assigned",
      title: `Care case assigned: ${displayName(person)}`,
      href: `/care/${c.id}`,
    });
    await audit(tx, ctx, { action: "care.assigned", summary: `Assigned a care case for ${displayName(person)}`, resourceType: "care_case", resourceId: c.id });
  });
}

export async function escalateCase(ctx: Ctx, id: string, toUserId: string, reason: string) {
  ctx.require("care.assign");
  if (!reason.trim()) throw new ValidationError("Add a short reason for escalating.");
  await ctx.run(async (tx) => {
    const c = await loadCase(tx, ctx, id);
    await assertTeamMember(tx, ctx.orgId, toUserId);
    await tx
      .update(careCases)
      .set({ escalatedAt: new Date(), escalatedToId: toUserId, priority: c.priority === "urgent" ? "urgent" : "high" })
      .where(eq(careCases.id, c.id));
    await tx.insert(careNotes).values({
      organizationId: ctx.orgId,
      caseId: c.id,
      authorId: ctx.userId,
      body: `Escalated: ${reason.trim().slice(0, 1000)}`,
      isPrivate: true,
    });
    const person = await findPersonOrThrow(tx, ctx.orgId, c.personId);
    await notify(tx, ctx.orgId, {
      userId: toUserId,
      type: "care.escalated",
      title: `Care case escalated to you: ${displayName(person)}`,
      href: `/care/${c.id}`,
    });
    await audit(tx, ctx, { action: "care.escalated", summary: `Escalated a care case for ${displayName(person)}`, resourceType: "care_case", resourceId: c.id });
  });
}

export async function resolveCase(ctx: Ctx, id: string, summary: string) {
  ctx.require("care.edit");
  await ctx.run(async (tx) => {
    const c = await loadCase(tx, ctx, id);
    await tx
      .update(careCases)
      .set({ status: "resolved", resolvedAt: new Date(), resolutionSummary: summary.trim().slice(0, 2000) || null, nextActionAt: null })
      .where(eq(careCases.id, c.id));
    await recordActivity(tx, ctx, {
      personId: c.personId,
      type: "care.resolved",
      summary: "Care case resolved",
      permission: "care.view_all",
      resourceType: "care_case",
      resourceId: c.id,
    });
  });
}

export async function reopenCase(ctx: Ctx, id: string) {
  ctx.require("care.edit");
  await ctx.run(async (tx) => {
    const c = await loadCase(tx, ctx, id);
    if (c.status !== "resolved") throw new ValidationError("Only resolved cases can be reopened.");
    await tx.update(careCases).set({ status: "reopened", resolvedAt: null }).where(eq(careCases.id, c.id));
    await recordActivity(tx, ctx, {
      personId: c.personId,
      type: "care.reopened",
      summary: "Care case reopened",
      permission: "care.view_all",
      resourceType: "care_case",
      resourceId: c.id,
    });
  });
}

export async function addCareNote(ctx: Ctx, caseId: string, body: string, isPrivate: boolean) {
  ctx.require("care.edit");
  if (isPrivate) ctx.require("care.private_notes");
  const text = body.trim();
  if (!text) throw new ValidationError("Write a note first.");
  await ctx.run(async (tx) => {
    const c = await loadCase(tx, ctx, caseId);
    await tx
      .insert(careNotes)
      .values({ organizationId: ctx.orgId, caseId: c.id, authorId: ctx.userId, body: text.slice(0, 5000), isPrivate });
    await tx.update(careCases).set({ updatedAt: new Date() }).where(eq(careCases.id, c.id));
    if (isPrivate) {
      await audit(tx, ctx, { action: "care.private_note.created", summary: "Added a private pastoral note", resourceType: "care_case", resourceId: c.id });
    }
  });
}

export async function careStats(ctx: Ctx) {
  const visibility = careVisibility(ctx);
  if (!visibility) return null;
  return ctx.run(async (tx) => {
    const rows = await tx
      .select({ status: careCases.status, priority: careCases.priority, n: count() })
      .from(careCases)
      .where(and(visibility, isNull(careCases.deletedAt)))
      .groupBy(careCases.status, careCases.priority);
    const open = rows.filter((r) => r.status !== "resolved").reduce((a, r) => a + r.n, 0);
    const urgent = rows.filter((r) => r.status !== "resolved" && r.priority === "urgent").reduce((a, r) => a + r.n, 0);
    const resolved = rows.filter((r) => r.status === "resolved").reduce((a, r) => a + r.n, 0);
    const [needsAction] = await tx
      .select({ n: count() })
      .from(careCases)
      .where(and(visibility, isNull(careCases.deletedAt), ne(careCases.status, "resolved"), or(isNull(careCases.assignedToId), lt(careCases.nextActionAt, new Date()))));
    const [avg] = await tx
      .select({ days: sql<number | null>`avg(extract(epoch from (${careCases.resolvedAt} - ${careCases.createdAt})) / 86400)` })
      .from(careCases)
      .where(and(visibility, eq(careCases.status, "resolved")));
    return { open, urgent, resolved, needsAction: needsAction?.n ?? 0, avgResolutionDays: avg?.days ? Number(avg.days) : null };
  });
}
