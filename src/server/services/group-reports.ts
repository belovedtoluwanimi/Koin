import "server-only";
import { and, asc, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { WEEKDAYS } from "@/lib/constants";
import { addDays, lastWeekday } from "@/lib/dates";
import { parseAmount } from "@/lib/money";
import { systemCtx, type Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import {
  attendance,
  groupMembers,
  groupReports,
  groups,
  notifications,
  organizationMemberships,
  people,
  rolePermissions,
  roles,
  users,
  type ReportVisitor,
} from "@/server/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import { churchCalendar } from "./calendar";
import { createVisitor } from "./followup";
import { canLead, groupVisibility, loadGroup, oversees, writeGroupAttendance } from "./groups";
import { notify } from "./notifications";

/** The most recent day on or before `today` the group meets, or null if no meeting day is set. */
export function expectedMeeting(meetingDay: string | null, today: string): string | null {
  const i = WEEKDAYS.findIndex((d) => d.toLowerCase() === meetingDay?.trim().toLowerCase());
  return i < 0 ? null : lastWeekday(today, i);
}

export type ReportStatus = "reported" | "did_not_meet" | "due" | "late" | "missing";

/** Where a group's report stands for the week ending `end`. */
export function reportStatus(opts: { report: { met: boolean } | null; expected: string | null; end: string; today: string }): ReportStatus {
  if (opts.report) return opts.report.met ? "reported" : "did_not_meet";
  if (opts.end < opts.today) return "missing";
  if (!opts.expected || opts.expected >= opts.today) return "due";
  const daysLate = Math.round((Date.parse(opts.today) - Date.parse(opts.expected)) / 86_400_000);
  return daysLate >= 3 ? "missing" : "late";
}

/** People who oversee groups of this kind: owners, groups.manage, and the kind's overseer permission. */
async function groupOverseers(tx: Tx, orgId: string, kind: string) {
  const keys = ["groups.manage", ...(kind === "house_fellowship" ? ["groups.house_fellowship"] : kind === "sunday_school" ? ["groups.sunday_school"] : [])];
  const rows = await tx
    .selectDistinct({ userId: organizationMemberships.userId })
    .from(organizationMemberships)
    .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
    .leftJoin(rolePermissions, and(eq(rolePermissions.roleId, roles.id), inArray(rolePermissions.permissionKey, keys)))
    .where(and(eq(organizationMemberships.organizationId, orgId), eq(organizationMemberships.status, "active"), or(eq(roles.isOwner, true), sql`${rolePermissions.permissionKey} is not null`)))
    .limit(20);
  return rows.map((r) => r.userId);
}

/** Everything the report form needs: the group, its members, and the report for that date if one was sent. */
export async function getReportForm(ctx: Ctx, groupId: string, date?: string | null) {
  return ctx.run(async (tx) => {
    const g = await loadGroup(tx, ctx, groupId);
    if (!canLead(ctx, g)) throw new ForbiddenError("Only this group's leaders and coordinators can send its report.");
    const { today } = await churchCalendar(tx, ctx.orgId);
    const meetingDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today ? date : (expectedMeeting(g.meetingDay, today) ?? today);
    const members = await tx
      .select({ id: people.id, firstName: people.firstName, lastName: people.lastName })
      .from(groupMembers)
      .innerJoin(people, eq(people.id, groupMembers.personId))
      .where(and(eq(groupMembers.groupId, g.id), isNull(people.deletedAt)))
      .orderBy(asc(people.firstName), asc(people.lastName));
    const presentRows = await tx
      .select({ personId: attendance.personId })
      .from(attendance)
      .where(and(eq(attendance.groupId, g.id), eq(attendance.date, meetingDate)));
    const [report] = await tx.select().from(groupReports).where(and(eq(groupReports.groupId, g.id), eq(groupReports.meetingDate, meetingDate)));
    return {
      group: { id: g.id, name: g.name, kind: g.kind, meetingDay: g.meetingDay },
      meetingDate,
      today,
      members,
      present: presentRows.map((p) => p.personId),
      report: report ?? null,
      // Giving in KOIN is recorded in naira for now.
      currency: "NGN",
    };
  });
}

const visitorRow = z.object({ name: z.string().trim().min(2).max(120), phone: z.string().trim().max(40).nullish() });
export const reportInput = z.object({
  meetingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the meeting date"),
  met: z.boolean().default(true),
  presentIds: z.array(z.uuid()).max(500).default([]),
  visitors: z.array(visitorRow).max(20).default([]),
  testimonies: z.string().trim().max(4000).nullish(),
  prayerPoints: z.string().trim().max(4000).nullish(),
  offering: z.string().trim().max(30).nullish(),
  notes: z.string().trim().max(4000).nullish(),
  needsAttention: z.string().trim().max(2000).nullish(),
});

/**
 * Saves the leader's report for one meeting (sending again updates it).
 * Who came becomes group attendance. Each new visitor becomes a visitor with a
 * follow-up journey and an owner (as if they'd filled in the connect card).
 */
export async function submitGroupReport(ctx: Ctx, groupId: string, raw: z.input<typeof reportInput>) {
  const input = reportInput.parse(raw);
  return ctx.run(async (tx) => {
    const g = await loadGroup(tx, ctx, groupId);
    if (!canLead(ctx, g)) throw new ForbiddenError("Only this group's leaders and coordinators can send its report.");
    const { today } = await churchCalendar(tx, ctx.orgId);
    if (input.meetingDate > today) throw new ValidationError("The meeting date can't be in the future.", { meetingDate: ["Not in the future"] });
    if (input.meetingDate < addDays(today, -60)) throw new ValidationError("Reports can be sent for meetings in the last 60 days.", { meetingDate: ["Within 60 days"] });
    let offeringMinor: number | null = null;
    if (input.met && input.offering) {
      offeringMinor = parseAmount(input.offering);
      if (offeringMinor === null) throw new ValidationError("Enter the offering as a number, e.g. 15000.", { offering: ["A number"] });
    }

    const present = input.met ? await writeGroupAttendance(ctx, tx, g, input.meetingDate, input.presentIds) : await writeGroupAttendance(ctx, tx, g, input.meetingDate, []);

    const [existing] = await tx.select().from(groupReports).where(and(eq(groupReports.groupId, g.id), eq(groupReports.meetingDate, input.meetingDate)));
    const visitors: ReportVisitor[] = [...(existing?.visitors ?? [])];
    if (input.met) {
      for (const v of input.visitors) {
        const [firstName, ...rest] = v.name.split(/\s+/);
        const created = await createVisitor(
          systemCtx(ctx.orgId),
          {
            firstName: firstName!,
            lastName: rest.join(" ") || undefined,
            phone: v.phone || undefined,
            visitDate: input.meetingDate,
            source: "manual",
            howHeard: `Visited ${g.name}`,
            wantsContact: true,
          },
          tx,
        );
        visitors.push({ name: v.name, phone: v.phone || null, personId: created.personId });
      }
    }

    const values = {
      met: input.met,
      present,
      visitors,
      testimonies: input.met ? input.testimonies || null : null,
      prayerPoints: input.prayerPoints || null,
      offeringMinor,
      notes: input.notes || null,
      needsAttention: input.needsAttention || null,
      submittedById: ctx.userId,
      submittedAt: new Date(),
    };
    const [report] = existing
      ? await tx
          .update(groupReports)
          .set({ ...values, ...(offeringMinor !== existing.offeringMinor ? { offeringConfirmedAt: null, offeringConfirmedById: null } : {}) })
          .where(eq(groupReports.id, existing.id))
          .returning()
      : await tx.insert(groupReports).values({ organizationId: ctx.orgId, groupId: g.id, meetingDate: input.meetingDate, ...values }).returning();

    if (input.needsAttention && input.needsAttention !== existing?.needsAttention) {
      for (const userId of await groupOverseers(tx, ctx.orgId, g.kind)) {
        if (userId === ctx.userId) continue;
        await notify(tx, ctx.orgId, {
          userId,
          type: "group.report",
          title: `${g.name} needs your attention`,
          body: input.needsAttention,
          href: `/groups/${g.id}/report?date=${input.meetingDate}`,
        });
      }
    }
    return { report: report!, newVisitors: input.met ? input.visitors.length : 0 };
  });
}

/**
 * For coordinators (and leaders, for their own groups): each active group's
 * report for the week ending `weeksAgo` weeks before today, with a status.
 */
export async function weeklyReportStatus(ctx: Ctx, weeksAgo = 0, kind?: string) {
  const v = groupVisibility(ctx);
  if (!v) throw new ForbiddenError();
  return ctx.run(async (tx) => {
    const { today } = await churchCalendar(tx, ctx.orgId);
    const end = addDays(today, -7 * Math.max(0, Math.min(52, weeksAgo)));
    const start = addDays(end, -6);
    const rows = await tx
      .select({ id: groups.id, name: groups.name, kind: groups.kind, meetingDay: groups.meetingDay, leaderId: groups.leaderId, assistantLeaderId: groups.assistantLeaderId, leaderName: users.name })
      .from(groups)
      .leftJoin(users, eq(users.id, groups.leaderId))
      .where(and(v, eq(groups.isActive, true), kind ? eq(groups.kind, kind) : undefined))
      .orderBy(asc(groups.name))
      .limit(500);
    const reports = rows.length
      ? await tx
          .select()
          .from(groupReports)
          .where(and(eq(groupReports.organizationId, ctx.orgId), inArray(groupReports.groupId, rows.map((r) => r.id)), gte(groupReports.meetingDate, start), lte(groupReports.meetingDate, end)))
          .orderBy(desc(groupReports.meetingDate))
      : [];
    const items = rows.map((g) => {
      const report = reports.find((r) => r.groupId === g.id) ?? null;
      const expected = expectedMeeting(g.meetingDay, end);
      return {
        ...g,
        expected,
        report,
        status: reportStatus({ report, expected, end, today }),
        canNudge: oversees(ctx, g.kind) && !!g.leaderId && !report,
        canReport: canLead(ctx, g),
      };
    });
    const totals = {
      groups: items.length,
      reported: items.filter((i) => i.status === "reported" || i.status === "did_not_meet").length,
      present: items.reduce((a, i) => a + (i.report?.present ?? 0), 0),
      visitors: items.reduce((a, i) => a + (i.report?.visitors.length ?? 0), 0),
      offeringMinor: items.reduce((a, i) => a + (i.report?.offeringMinor ?? 0), 0),
    };
    return { start, end, today, items, totals };
  });
}

/** Recent reports for one group (its page). */
export async function listGroupReports(ctx: Ctx, groupId: string, limit = 8) {
  return ctx.run(async (tx) => {
    const g = await loadGroup(tx, ctx, groupId);
    return tx
      .select({ id: groupReports.id, meetingDate: groupReports.meetingDate, met: groupReports.met, present: groupReports.present, visitors: groupReports.visitors, submittedAt: groupReports.submittedAt, needsAttention: groupReports.needsAttention })
      .from(groupReports)
      .where(eq(groupReports.groupId, g.id))
      .orderBy(desc(groupReports.meetingDate))
      .limit(limit);
  });
}

/** A coordinator's gentle reminder to the leader (at most once a day per group). */
export async function nudgeLeader(ctx: Ctx, groupId: string) {
  return ctx.run(async (tx) => {
    const g = await loadGroup(tx, ctx, groupId);
    if (!oversees(ctx, g.kind)) throw new ForbiddenError("Only coordinators can send reminders.");
    if (!g.leaderId) throw new ValidationError("This group has no leader yet. Choose one on the group's page.");
    const href = `/groups/${g.id}/report`;
    const [recent] = await tx
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.userId, g.leaderId), eq(notifications.type, "group.report"), eq(notifications.href, href), sql`${notifications.createdAt} > now() - interval '20 hours'`))
      .limit(1);
    if (recent) throw new ValidationError("A reminder already went today. Try again tomorrow.");
    await notify(tx, ctx.orgId, { userId: g.leaderId, type: "group.report", title: `Please send this week's report for ${g.name}`, body: "It takes about two minutes.", href });
    return g.name;
  });
}

/** Daily: reminds leaders the day after their meeting if no report has arrived. */
export async function sendReportReminders(ctx: Ctx) {
  return ctx.run(async (tx) => {
    const { today } = await churchCalendar(tx, ctx.orgId);
    const yesterday = addDays(today, -1);
    const day = WEEKDAYS[new Date(`${yesterday}T12:00:00Z`).getUTCDay()]!;
    const due = await tx
      .select({ id: groups.id, name: groups.name, leaderId: groups.leaderId })
      .from(groups)
      .where(
        and(
          eq(groups.organizationId, ctx.orgId),
          isNull(groups.deletedAt),
          eq(groups.isActive, true),
          sql`lower(trim(${groups.meetingDay})) = ${day.toLowerCase()}`,
          sql`${groups.leaderId} is not null`,
          sql`not exists (select 1 from ${groupReports} r where r.group_id = ${groups.id} and r.meeting_date = ${yesterday}::date)`,
        ),
      )
      .limit(500);
    for (const g of due) {
      await notify(tx, ctx.orgId, {
        userId: g.leaderId,
        type: "group.report",
        title: `How did ${g.name} go yesterday?`,
        body: "Send your report: who came, any visitors, prayer points. It takes about two minutes.",
        href: `/groups/${g.id}/report?date=${yesterday}`,
      });
    }
    return due.length;
  });
}

/** Finance confirms the offering a leader reported. */
export async function confirmOffering(ctx: Ctx, reportId: string) {
  ctx.require("giving.manage");
  if (!z.uuid().safeParse(reportId).success) throw new NotFoundError("We couldn't find that report.");
  await ctx.run(async (tx) => {
    const [r] = await tx.select().from(groupReports).where(and(eq(groupReports.id, reportId), eq(groupReports.organizationId, ctx.orgId)));
    if (!r) throw new NotFoundError("We couldn't find that report.");
    if (!r.offeringMinor) throw new ValidationError("This report has no offering to confirm.");
    await tx.update(groupReports).set({ offeringConfirmedAt: new Date(), offeringConfirmedById: ctx.userId }).where(eq(groupReports.id, r.id));
  });
}

/**
 * For the dashboard: this week's reports the signed-in leader still owes, and
 * (for coordinators) how many groups they oversee are late or missing.
 */
export async function reportGaps(ctx: Ctx, tx: Tx) {
  const v = groupVisibility(ctx);
  if (!v || !ctx.userId) return { mine: [], late: 0 };
  const { today } = await churchCalendar(tx, ctx.orgId);
  const start = addDays(today, -6);
  const rows = await tx
    .select({ id: groups.id, name: groups.name, kind: groups.kind, meetingDay: groups.meetingDay, leaderId: groups.leaderId, assistantLeaderId: groups.assistantLeaderId })
    .from(groups)
    .where(and(v, eq(groups.isActive, true), sql`${groups.meetingDay} is not null`))
    .limit(500);
  if (rows.length === 0) return { mine: [], late: 0 };
  const sent = await tx
    .select({ groupId: groupReports.groupId })
    .from(groupReports)
    .where(and(eq(groupReports.organizationId, ctx.orgId), inArray(groupReports.groupId, rows.map((r) => r.id)), gte(groupReports.meetingDate, start)));
  const reported = new Set(sent.map((s) => s.groupId));
  const owing = rows.filter((g) => {
    if (reported.has(g.id)) return false;
    const status = reportStatus({ report: null, expected: expectedMeeting(g.meetingDay, today), end: today, today });
    return status === "late" || status === "missing";
  });
  return {
    mine: owing.filter((g) => g.leaderId === ctx.userId || g.assistantLeaderId === ctx.userId).map((g) => ({ id: g.id, name: g.name })),
    late: owing.filter((g) => oversees(ctx, g.kind)).length,
  };
}
