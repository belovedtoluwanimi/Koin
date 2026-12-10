import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { formatDate } from "@/lib/utils";
import { verifyPassword } from "@/server/auth/crypto";
import type { OrgContext } from "@/server/authz/context";
import { runAsSystem } from "@/server/db";
import {
  activities,
  auditLogs,
  automationRuns,
  careCases,
  files,
  groupReports,
  householdMembers,
  households,
  messages,
  notifications,
  people,
  prayerRequests,
  scheduledJobs,
  users,
} from "@/server/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { audit } from "./audit";
import { deleteStoredFiles } from "./files";
import { displayName } from "./people";

/** What a scrubbed name is replaced with in entries that must stay (the audit log, others' notes). */
const ERASED = "[erased person]";

export const eraseInput = z.object({
  confirmName: z.string().trim().min(1, "Type their name to confirm"),
  password: z.string().min(1, "Enter your password"),
});

/**
 * Permanently erases one ARCHIVED person (a data-protection erasure request), with everything
 * linked to them: follow-ups, care cases and notes, prayer requests, messages, activity, attendance,
 * groups, serving, events, household, member-app account, discipleship, absence reviews, their photo,
 * and any duplicate records merged into them. Entries that must stay (the audit log, others'
 * notifications and activity) keep their place but lose the name. Owner only, with their password.
 */
export async function erasePerson(ctx: OrgContext, id: string, raw: z.input<typeof eraseInput>) {
  if (!ctx.membership.isOwner) throw new ForbiddenError("Only the church's owner can permanently erase someone.");
  if (!z.uuid().safeParse(id).success) throw new NotFoundError("We couldn't find that person.");
  const input = eraseInput.parse(raw);

  const [p] = await ctx.run((tx) => tx.select().from(people).where(and(eq(people.id, id), eq(people.organizationId, ctx.orgId))).limit(1));
  if (!p) throw new NotFoundError("We couldn't find that person.");
  if (!p.deletedAt) throw new ValidationError("Archive this person first. Only an archived person can be permanently erased.");
  if (p.mergedIntoId) throw new ValidationError("This record was merged into another. Erase the person it was merged into instead.");
  const names = new Set([displayName(p), `${p.firstName} ${p.lastName}`.trim()].map((n) => n.toLowerCase()));
  if (!names.has(input.confirmName.replace(/\s+/g, " ").toLowerCase())) {
    throw new ValidationError("The name doesn't match. Type it exactly as shown.", { confirmName: ["Doesn't match their name"] });
  }
  const [u] = await runAsSystem((tx) => tx.select({ hash: users.passwordHash }).from(users).where(eq(users.id, ctx.userId)));
  if (!u || !(await verifyPassword(input.password, u.hash))) throw new ValidationError("That password isn't right.", { password: ["Incorrect password"] });

  const storageKeys = await ctx.run(async (tx) => {
    // The person, plus every duplicate merged into them (and into those), all in this church.
    const idRows = await tx.execute<{ id: string }>(sql`
      with recursive chain(id) as (
        select ${id}::uuid
        union
        select p.id from people p join chain c on p.merged_into_id = c.id where p.organization_id = ${ctx.orgId}
      )
      select id from chain`);
    const ids = idRows.map((r) => r.id);
    const rows = await tx.select().from(people).where(and(inArray(people.id, ids), eq(people.organizationId, ctx.orgId)));
    const idList = sql`array[${sql.join(
      ids.map((v) => sql`${v}`),
      sql`, `,
    )}]::text[]`;

    // Names to take out of what stays. Only full names: a first name alone is too common to replace safely.
    const nameVariants = [
      ...new Set(
        rows.flatMap((r) => [displayName(r), `${r.firstName} ${r.lastName}`.trim(), r.preferredName ? `${r.preferredName} ${r.lastName}`.trim() : ""]).filter((n) => n.length >= 3 && n.includes(" ")),
      ),
    ];

    const caseIds = (await tx.select({ id: careCases.id }).from(careCases).where(and(inArray(careCases.personId, ids), eq(careCases.organizationId, ctx.orgId)))).map((r) => r.id);
    const householdIds = (await tx.select({ id: householdMembers.householdId }).from(householdMembers).where(and(inArray(householdMembers.personId, ids), eq(householdMembers.organizationId, ctx.orgId)))).map((r) => r.id);

    // Rows that only point at them loosely (kept when a person is archived): delete them.
    const msgIds = (await tx.delete(messages).where(and(inArray(messages.personId, ids), eq(messages.organizationId, ctx.orgId))).returning({ id: messages.id })).map((r) => r.id);
    await tx.delete(prayerRequests).where(and(inArray(prayerRequests.personId, ids), eq(prayerRequests.organizationId, ctx.orgId)));
    const runIds = (await tx.delete(automationRuns).where(and(inArray(automationRuns.personId, ids), eq(automationRuns.organizationId, ctx.orgId))).returning({ id: automationRuns.id })).map((r) => r.id);
    const anyOf = (list: string[]) =>
      list.length
        ? sql`array[${sql.join(
            list.map((v) => sql`${v}`),
            sql`, `,
          )}]::text[]`
        : sql`array[]::text[]`;
    await tx.delete(scheduledJobs).where(
      and(
        eq(scheduledJobs.organizationId, ctx.orgId),
        sql`(${scheduledJobs.payload}->>'messageId' = any(${anyOf(msgIds)})
          or ${scheduledJobs.payload}->>'runId' = any(${anyOf(runIds)})
          or ${scheduledJobs.payload}->>'personId' = any(${idList})
          ${nameVariants.length ? sql`or ${sql.join(
            nameVariants.map((n) => sql`position(${n} in ${scheduledJobs.payload}::text) > 0`),
            sql` or `,
          )}` : sql``})`,
      ),
    );
    // A group report's visitor list may name them.
    await tx
      .update(groupReports)
      .set({
        visitors: sql`(select coalesce(jsonb_agg(v), '[]'::jsonb) from jsonb_array_elements(${groupReports.visitors}) v where coalesce(v->>'personId', '') <> all(${idList}))`,
      })
      .where(and(eq(groupReports.organizationId, ctx.orgId), sql`exists (select 1 from jsonb_array_elements(${groupReports.visitors}) v where v->>'personId' = any(${idList}))`));
    // Alerts about them or their care cases.
    const linked = [...ids, ...caseIds];
    await tx.delete(notifications).where(
      and(
        eq(notifications.organizationId, ctx.orgId),
        sql`(${sql.join(
          linked.map((v) => sql`position(${v} in coalesce(${notifications.href}, '')) > 0`),
          sql` or `,
        )})`,
      ),
    );

    // Everything else that belongs to them goes with the person row (cascades): follow-ups and tasks,
    // care cases with notes and appointments, activity, attendance, group and serving memberships and
    // assignments, blockouts, event registrations, household membership, member account, sessions,
    // sign-in codes and change requests, discipleship participation and progress, absence reviews.
    await tx.delete(people).where(and(inArray(people.id, ids), eq(people.organizationId, ctx.orgId)));

    // A household left with nobody in it goes too (it held their address).
    if (householdIds.length) {
      await tx
        .delete(households)
        .where(
          and(
            inArray(households.id, householdIds),
            eq(households.organizationId, ctx.orgId),
            sql`not exists (select 1 from ${householdMembers} hm where hm.household_id = ${households.id})`,
          ),
        );
    }

    // Their photo.
    const photoIds = rows.map((r) => r.photoFileId).filter((v): v is string => !!v);
    const keys = photoIds.length
      ? (await tx.delete(files).where(and(inArray(files.id, photoIds), eq(files.organizationId, ctx.orgId))).returning({ key: files.storageKey })).map((r) => r.key)
      : [];

    // What stays keeps its place but loses the name: the audit log, and others' alerts and activity.
    for (const n of nameVariants) {
      const inJson = JSON.stringify(n).slice(1, -1);
      await tx
        .update(auditLogs)
        .set({
          summary: sql`replace(${auditLogs.summary}, ${n}, ${ERASED})`,
          metadata: sql`replace(${auditLogs.metadata}::text, ${inJson}, ${ERASED})::jsonb`,
        })
        .where(and(eq(auditLogs.organizationId, ctx.orgId), sql`(position(${n} in ${auditLogs.summary}) > 0 or position(${inJson} in ${auditLogs.metadata}::text) > 0)`));
      await tx
        .update(notifications)
        .set({ title: sql`replace(${notifications.title}, ${n}, ${ERASED})`, body: sql`replace(${notifications.body}, ${n}, ${ERASED})` })
        .where(and(eq(notifications.organizationId, ctx.orgId), sql`(position(${n} in ${notifications.title}) > 0 or position(${n} in coalesce(${notifications.body}, '')) > 0)`));
      await tx
        .update(activities)
        .set({ summary: sql`replace(${activities.summary}, ${n}, ${ERASED})` })
        .where(and(eq(activities.organizationId, ctx.orgId), sql`position(${n} in ${activities.summary}) > 0`));
    }

    await audit(tx, ctx, {
      action: "person.erased",
      summary: `Permanently erased a person (archived on ${formatDate(p.deletedAt)})`,
      resourceType: "person",
      resourceId: id,
      metadata: { records: ids.length },
    });
    return keys;
  });
  // The photo's bytes in file storage, once the rows are gone.
  await deleteStoredFiles(storageKeys);
}
