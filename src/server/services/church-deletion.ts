import "server-only";
import { and, count, eq, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { formatDate } from "@/lib/utils";
import { verifyPassword } from "@/server/auth/crypto";
import type { OrgContext } from "@/server/authz/context";
import { runAsSystem, type Tx } from "@/server/db";
import {
  files,
  groups,
  organizationMemberships,
  organizations,
  payments,
  people,
  roles,
  scheduledJobs,
  subscriptions,
  TENANT_TABLES,
  users,
} from "@/server/db/schema";
import { appUrl, sendEmail } from "@/server/email";
import { ForbiddenError, ValidationError } from "@/server/errors";
import { audit } from "./audit";
import { deleteStoredFiles } from "./files";

/**
 * Deleting a church, the way most services do it:
 *  1. Only the owner can ask, after typing the church's name and their password.
 *  2. The church is locked straight away and erased after a 30-day grace period.
 *     The owner can cancel at any time before then and everything comes back.
 *  3. The paid plan stops renewing and the saved card is removed at once.
 *  4. The whole team is told by email; the owner gets a reminder 3 days before.
 *  5. On the day, every record is erased. Only payment records are kept, as the law
 *     requires for accounting, under the church's name.
 */
export const DELETION_GRACE_DAYS = 30;
const REMINDER_DAYS = 3;
const DAY = 86_400_000;

export const DELETION_REASONS = [
  { value: "closing", label: "Our church or ministry is closing" },
  { value: "merging", label: "We're merging with another church" },
  { value: "other_tool", label: "We're moving to another tool" },
  { value: "too_expensive", label: "It costs too much" },
  { value: "not_using", label: "We aren't using it enough" },
  { value: "missing", label: "It's missing something we need" },
  { value: "duplicate", label: "This was a test or a duplicate workspace" },
  { value: "other", label: "Something else" },
] as const;

function assertOwner(ctx: OrgContext) {
  if (!ctx.membership.isOwner) throw new ForbiddenError("Only the church's owner can delete it. Ask them, or ask them to make you an owner.");
}

/** What will be erased, so the owner can see it before deciding. */
export async function deletionSummary(ctx: OrgContext) {
  assertOwner(ctx);
  return ctx.run(async (tx) => {
    const n = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
    const org = ctx.orgId;
    const [sub] = await tx
      .select({ planCode: subscriptions.planCode, source: subscriptions.source, end: subscriptions.currentPeriodEnd, hasCard: sql<boolean>`${subscriptions.encryptedAuthorization} is not null` })
      .from(subscriptions)
      .where(eq(subscriptions.organizationId, org));
    return {
      people: await n(tx.select({ n: count() }).from(people).where(and(eq(people.organizationId, org), isNull(people.deletedAt)))),
      team: await n(tx.select({ n: count() }).from(organizationMemberships).where(and(eq(organizationMemberships.organizationId, org), eq(organizationMemberships.status, "active")))),
      groups: await n(tx.select({ n: count() }).from(groups).where(and(eq(groups.organizationId, org), isNull(groups.deletedAt)))),
      files: await n(tx.select({ n: count() }).from(files).where(eq(files.organizationId, org))),
      payments: await n(tx.select({ n: count() }).from(payments).where(and(eq(payments.organizationId, org), eq(payments.status, "success")))),
      /** When it would be erased if the owner asked today. */
      until: new Date(Date.now() + DELETION_GRACE_DAYS * DAY),
      subscription: sub && sub.planCode !== "free" ? { planCode: sub.planCode, source: sub.source, end: sub.end, hasCard: sub.hasCard } : null,
    };
  });
}

/** Whole days left before the church is erased. */
export function daysUntil(d: Date) {
  return Math.max(0, Math.ceil((d.getTime() - Date.now()) / DAY));
}

export const deletionInput = z.object({
  confirmName: z.string().trim().min(1, "Type your church's name to confirm"),
  password: z.string().min(1, "Enter your password"),
  reason: z.string().trim().max(40).optional().default(""),
  feedback: z.string().trim().max(2000).optional().default(""),
  understood: z.literal("on", { error: "Tick the box to confirm you understand" }),
});

/** Team members' emails, for telling everyone what's happening. */
async function teamEmails(tx: Tx, orgId: string, ownersOnly = false) {
  const rows = await tx
    .select({ email: users.email, name: users.name, isOwner: roles.isOwner })
    .from(organizationMemberships)
    .innerJoin(users, eq(users.id, organizationMemberships.userId))
    .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
    .where(and(eq(organizationMemberships.organizationId, orgId), eq(organizationMemberships.status, "active")));
  return rows.filter((r) => !ownersOnly || r.isOwner);
}

function mailAll(to: { email: string }[], subject: string, text: string) {
  return Promise.all(to.map((r) => sendEmail({ to: r.email, subject, text: `Hello,\n\n${text}\n\n— The KOIN team` }).catch(() => undefined)));
}

export async function requestDeletion(ctx: OrgContext, raw: unknown) {
  assertOwner(ctx);
  const input = deletionInput.parse(raw);
  if (input.confirmName.toLowerCase() !== ctx.org.name.trim().toLowerCase()) {
    throw new ValidationError("The name doesn't match. Type it exactly as shown.", { confirmName: ["Doesn't match your church's name"] });
  }
  const [u] = await runAsSystem((tx) => tx.select({ hash: users.passwordHash }).from(users).where(eq(users.id, ctx.userId)));
  if (!u || !(await verifyPassword(input.password, u.hash))) throw new ValidationError("That password isn't right.", { password: ["Incorrect password"] });

  const now = new Date();
  const scheduledFor = new Date(now.getTime() + DELETION_GRACE_DAYS * DAY);
  const reason = DELETION_REASONS.find((r) => r.value === input.reason)?.label ?? null;
  const team = await ctx.run(async (tx) => {
    const [org] = await tx.select({ scheduled: organizations.deletionScheduledFor }).from(organizations).where(eq(organizations.id, ctx.orgId)).for("update");
    if (org?.scheduled) throw new ValidationError("This church is already scheduled for deletion.");
    await tx
      .update(organizations)
      .set({
        deletionScheduledFor: scheduledFor,
        deletionRequestedAt: now,
        deletionRequestedById: ctx.userId,
        deletionReason: [reason, input.feedback].filter(Boolean).join(" — ") || null,
        deletionReminderSentAt: null,
        updatedAt: now,
      })
      .where(eq(organizations.id, ctx.orgId));
    // Stop billing now: no renewals, and the saved card is removed.
    await tx
      .update(subscriptions)
      .set({ cancelAtPeriodEnd: true, encryptedAuthorization: null, card: null, updatedAt: now })
      .where(eq(subscriptions.organizationId, ctx.orgId));
    await audit(tx, ctx, {
      action: "organization.deletion_scheduled",
      summary: `Scheduled the church for deletion on ${formatDate(scheduledFor)}${reason ? ` (${reason})` : ""}`,
      resourceType: "organization",
      resourceId: ctx.orgId,
    });
    return teamEmails(tx, ctx.orgId);
  });

  await mailAll(
    team,
    `${ctx.org.name} will be deleted on ${formatDate(scheduledFor)}`,
    `${ctx.user.name} has asked for ${ctx.org.name}'s KOIN workspace to be deleted.\n\nThe workspace is now closed. On ${formatDate(scheduledFor)} all of its information (people, follow-up, care, prayer, groups, attendance, messages and files) will be permanently erased.\n\nChanged your mind? The church's owner can cancel the deletion until then, and everything will be just as it was:\n${appUrl(`/w/${ctx.org.slug}/deleting`)}\n\nAny paid plan has stopped renewing and the saved card has been removed.`,
  );
  return scheduledFor;
}

export async function cancelDeletion(ctx: OrgContext) {
  assertOwner(ctx);
  const now = new Date();
  const team = await ctx.run(async (tx) => {
    const [org] = await tx.select({ scheduled: organizations.deletionScheduledFor }).from(organizations).where(eq(organizations.id, ctx.orgId)).for("update");
    if (!org?.scheduled) throw new ValidationError("This church isn't scheduled for deletion.");
    await tx
      .update(organizations)
      .set({ deletionScheduledFor: null, deletionRequestedAt: null, deletionRequestedById: null, deletionReason: null, deletionReminderSentAt: null, updatedAt: now })
      .where(eq(organizations.id, ctx.orgId));
    // Messages and automation steps that came due while the church was closed are now out of date: don't send them late.
    await tx
      .update(scheduledJobs)
      .set({ status: "failed", lastError: "Skipped: the church was closed for deletion at the time" })
      .where(and(eq(scheduledJobs.organizationId, ctx.orgId), eq(scheduledJobs.status, "pending"), lt(scheduledJobs.runAt, now)));
    await audit(tx, ctx, { action: "organization.deletion_cancelled", summary: "Cancelled the church's deletion", resourceType: "organization", resourceId: ctx.orgId });
    return teamEmails(tx, ctx.orgId);
  });
  await mailAll(team, `${ctx.org.name} won't be deleted`, `${ctx.user.name} has cancelled the deletion of ${ctx.org.name}'s KOIN workspace. Everything is just as it was:\n${appUrl(`/w/${ctx.org.slug}`)}\n\nIf you paid for a plan, turn automatic renewal back on and add a card in Administration → Billing.`);
}

/**
 * Erases everything the church has in KOIN, except payment records. Tables are
 * emptied in passes so references between them never block the delete.
 */
async function eraseChurch(orgId: string) {
  // Pictures in file storage go too (the rows that point at them are erased below).
  const stored = await runAsSystem((tx) => tx.select({ key: files.storageKey }).from(files).where(eq(files.organizationId, orgId)));
  await runAsSystem(async (tx) => {
    const keep = new Set<string>(["payments"]);
    let left = TENANT_TABLES.filter((t) => !keep.has(t)).reverse();
    for (let pass = 0; pass < 6 && left.length; pass++) {
      const failed: typeof left = [];
      for (const table of left) {
        try {
          await tx.transaction((sp) => sp.execute(sql`delete from ${sql.identifier(table)} where organization_id = ${orgId}`));
        } catch {
          failed.push(table);
        }
      }
      left = failed;
    }
    if (left.length) throw new Error(`Couldn't erase ${left.join(", ")}`);
    await tx
      .update(organizations)
      .set({
        // Free the address for someone else, and keep only the name (it appears on the payment records).
        slug: `deleted-${orgId.slice(0, 8)}-${Date.now().toString(36)}`,
        description: null,
        logoFileId: null,
        coverFileId: null,
        address: null,
        city: null,
        phone: null,
        email: null,
        website: null,
        socialLinks: {},
        primaryAdminId: null,
        deletionRequestedById: null,
        deletionReason: null,
        deletedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, orgId));
  });
  await deleteStoredFiles(stored.map((f) => f.key));
}

/** Daily: reminds owners 3 days before, and erases churches whose date has come. Safe to repeat. */
export async function runDeletionCycle(now = new Date()) {
  const result = { reminded: 0, erased: 0, failed: 0 };
  const due = await runAsSystem((tx) =>
    tx
      .select({ id: organizations.id, name: organizations.name, slug: organizations.slug, scheduledFor: organizations.deletionScheduledFor, reminded: organizations.deletionReminderSentAt })
      .from(organizations)
      .where(and(isNotNull(organizations.deletionScheduledFor), isNull(organizations.deletedAt), lte(organizations.deletionScheduledFor, new Date(now.getTime() + REMINDER_DAYS * DAY)))),
  );
  for (const o of due) {
    const when = o.scheduledFor!;
    if (when > now) {
      if (o.reminded) continue;
      const owners = await runAsSystem(async (tx) => {
        await tx.update(organizations).set({ deletionReminderSentAt: now }).where(eq(organizations.id, o.id));
        return teamEmails(tx, o.id, true);
      });
      await mailAll(
        owners,
        `${o.name} will be deleted on ${formatDate(when)}`,
        `This is a reminder that ${o.name}'s KOIN workspace and all of its information will be permanently erased on ${formatDate(when)}.\n\nIf you'd like to keep it, cancel the deletion here:\n${appUrl(`/w/${o.slug}/deleting`)}\n\nIf you still want it deleted, you don't need to do anything.`,
      );
      result.reminded++;
      continue;
    }
    try {
      const owners = await runAsSystem((tx) => teamEmails(tx, o.id, true));
      await eraseChurch(o.id);
      await mailAll(
        owners,
        `${o.name} has been deleted from KOIN`,
        `${o.name}'s KOIN workspace and all of its information have now been permanently erased, as requested.\n\nWe keep only your payment records, as the law requires for accounting. Your own KOIN sign-in still works if you belong to another church, or want to start again.\n\nThank you for using KOIN. If there's anything we could have done better, just reply to this email.`,
      );
      result.erased++;
    } catch (e) {
      console.error("[koin:deletion]", o.id, e);
      result.failed++;
    }
  }
  return result;
}

/** Churches closed for deletion: their scheduled work waits (and is skipped if the deletion is cancelled). */
export function closedChurchIds(tx: Tx) {
  return tx.select({ id: organizations.id }).from(organizations).where(isNotNull(organizations.deletionScheduledFor));
}
