import "server-only";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  ne,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import { addDays, formatInZone, todayIn, toLocalInput } from "@/lib/dates";
import { effectivePermissions, type Ctx } from "@/server/authz/context";
import type { Tx } from "@/server/db";
import {
  careAppointments,
  careCases,
  organizationMemberships,
  people,
  rolePermissions,
  roles,
  users,
} from "@/server/db/schema";
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/server/errors";
import { audit } from "./audit";
import { churchCalendar } from "./calendar";
import { careVisibility } from "./care";
import { notify } from "./notifications";
import { displayName } from "./people";

export const APPOINTMENT_MODES = [
  { key: "in_person", label: "In person" },
  { key: "phone", label: "Phone call" },
  { key: "video", label: "Video call" },
] as const;
export const APPOINTMENT_STATUSES = [
  "scheduled",
  "done",
  "missed",
  "cancelled",
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

const appointmentInput = z.object({
  startsAt: z.coerce
    .date({ error: "Choose when it is" })
    .refine((d) => !Number.isNaN(d.getTime()), "Choose when it is"),
  durationMinutes: z.coerce
    .number()
    .int()
    .min(10, "At least 10 minutes")
    .max(480, "Up to 8 hours")
    .default(60),
  mode: z.enum(["in_person", "phone", "video"]).default("in_person"),
  location: z
    .string()
    .trim()
    .max(300)
    .transform((v) => v || null)
    .nullish(),
  counsellorId: z.uuid({ error: "Choose a counsellor" }),
});
export type AppointmentInput = z.input<typeof appointmentInput>;

/** Team members who may counsel: active, and allowed to see care (their own or all cases). */
export async function careTeam(ctx: Ctx, tx?: Tx) {
  const exec = async (t: Tx) => {
    const rows = await t
      .select({
        userId: organizationMemberships.userId,
        name: users.name,
        isOwner: roles.isOwner,
        granted: organizationMemberships.grantedPermissions,
        revoked: organizationMemberships.revokedPermissions,
        rolePerms: sql<
          string[]
        >`coalesce(array_agg(${rolePermissions.permissionKey}) filter (where ${rolePermissions.permissionKey} is not null), '{}')`,
      })
      .from(organizationMemberships)
      .innerJoin(users, eq(users.id, organizationMemberships.userId))
      .innerJoin(roles, eq(roles.id, organizationMemberships.roleId))
      .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
      .where(
        and(
          eq(organizationMemberships.organizationId, ctx.orgId),
          eq(organizationMemberships.status, "active"),
        ),
      )
      .groupBy(
        organizationMemberships.userId,
        users.name,
        roles.isOwner,
        organizationMemberships.grantedPermissions,
        organizationMemberships.revokedPermissions,
      )
      .orderBy(asc(users.name));
    return rows
      .filter((r) => {
        const p = effectivePermissions({
          isOwner: r.isOwner,
          rolePermissions: r.rolePerms,
          granted: r.granted,
          revoked: r.revoked,
        });
        return p.has("care.view") || p.has("care.view_all");
      })
      .map((r) => ({ id: r.userId, name: r.name }));
  };
  return tx ? exec(tx) : ctx.run(exec);
}

/** The case, if the viewer can see it (the same rule as the care list). */
async function visibleCase(tx: Tx, ctx: Ctx, caseId: string) {
  const v = careVisibility(ctx);
  if (!v) throw new ForbiddenError();
  if (!z.uuid().safeParse(caseId).success)
    throw new NotFoundError("We couldn't find that care case.");
  const [c] = await tx
    .select({
      id: careCases.id,
      personId: careCases.personId,
      status: careCases.status,
      assignedToId: careCases.assignedToId,
    })
    .from(careCases)
    .where(and(eq(careCases.id, caseId), isNull(careCases.deletedAt), v))
    .limit(1);
  if (!c) throw new NotFoundError("We couldn't find that care case.");
  return c;
}

async function visibleAppointment(tx: Tx, ctx: Ctx, id: string) {
  if (!z.uuid().safeParse(id).success)
    throw new NotFoundError("We couldn't find that appointment.");
  const [a] = await tx
    .select()
    .from(careAppointments)
    .where(
      and(
        eq(careAppointments.id, id),
        eq(careAppointments.organizationId, ctx.orgId),
      ),
    )
    .limit(1);
  if (!a) throw new NotFoundError("We couldn't find that appointment.");
  const c = await visibleCase(tx, ctx, a.caseId);
  return { a, c };
}

/** "Tue 14 Jan, 4:00 pm" in the church's time zone. */
function whenText(d: Date, timeZone: string) {
  return formatInZone(d, timeZone, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** A counsellor can't be in two places at once: refuse an appointment that overlaps another of theirs. */
async function assertFree(
  tx: Tx,
  orgId: string,
  counsellorId: string,
  startsAt: Date,
  minutes: number,
  exceptId?: string,
) {
  const ends = new Date(startsAt.getTime() + minutes * 60_000);
  const [clash] = await tx
    .select({ startsAt: careAppointments.startsAt })
    .from(careAppointments)
    .where(
      and(
        eq(careAppointments.organizationId, orgId),
        eq(careAppointments.counsellorId, counsellorId),
        eq(careAppointments.status, "scheduled"),
        exceptId ? ne(careAppointments.id, exceptId) : undefined,
        lt(careAppointments.startsAt, ends),
        sql`${careAppointments.startsAt} + make_interval(mins => ${careAppointments.durationMinutes}) > ${startsAt.toISOString()}::timestamptz`,
      ),
    )
    .limit(1);
  if (clash) {
    const cal = await churchCalendar(tx, orgId);
    throw new ValidationError(
      `That counsellor already has an appointment at ${whenText(clash.startsAt, cal.timezone)}. Choose another time.`,
      { startsAt: ["Clashes"] },
    );
  }
}

async function assertCounsellor(
  tx: Tx,
  ctx: Ctx,
  userId: string,
  c: { assignedToId: string | null },
) {
  // Naming a counsellor shows them the whole case (see careVisibility), so
  // bringing in anyone other than yourself or the current assignee is an
  // assignment: it needs care.assign.
  if (userId !== ctx.userId && userId !== c.assignedToId)
    ctx.require("care.assign");
  if (!(await careTeam(ctx, tx)).some((m) => m.id === userId)) {
    throw new ValidationError(
      "Choose someone on the team who can see care cases.",
      { counsellorId: ["Can't see care"] },
    );
  }
}

export async function scheduleAppointment(
  ctx: Ctx,
  caseId: string,
  raw: AppointmentInput,
) {
  ctx.require("care.edit");
  const input = appointmentInput.parse(raw);
  return ctx.run(async (tx) => {
    const c = await visibleCase(tx, ctx, caseId);
    if (c.status === "resolved")
      throw new ValidationError(
        "This case is resolved. Reopen it to book an appointment.",
      );
    await assertCounsellor(tx, ctx, input.counsellorId, c);
    await assertFree(
      tx,
      ctx.orgId,
      input.counsellorId,
      input.startsAt,
      input.durationMinutes,
    );
    const [a] = await tx
      .insert(careAppointments)
      .values({
        ...input,
        organizationId: ctx.orgId,
        caseId,
        createdById: ctx.userId,
      })
      .returning({ id: careAppointments.id });
    await announce(
      tx,
      ctx,
      caseId,
      a!.id,
      input.counsellorId,
      input.startsAt,
      "booked",
    );
    await audit(tx, ctx, {
      action: "care.appointment.created",
      summary: "Booked a care appointment",
      resourceType: "care_case",
      resourceId: caseId,
    });
    return a!.id;
  });
}

/** Tells the counsellor (unless they booked it themselves). Names stay in KOIN: outside alerts are generic. */
async function announce(
  tx: Tx,
  ctx: Ctx,
  caseId: string,
  id: string,
  counsellorId: string,
  startsAt: Date,
  what: "booked" | "moved",
) {
  if (counsellorId === ctx.userId) return;
  const [p] = await tx
    .select({
      firstName: people.firstName,
      lastName: people.lastName,
      preferredName: people.preferredName,
    })
    .from(careCases)
    .innerJoin(people, eq(people.id, careCases.personId))
    .where(eq(careCases.id, caseId));
  const cal = await churchCalendar(tx, ctx.orgId);
  await notify(tx, ctx.orgId, {
    userId: counsellorId,
    type: "care.appointment",
    title: `${what === "booked" ? "Care appointment booked" : "Care appointment moved"}: ${p ? displayName(p) : "someone"}, ${whenText(startsAt, cal.timezone)}`,
    href: `/care/${caseId}#appointment-${id}`,
  });
}

export async function updateAppointment(
  ctx: Ctx,
  id: string,
  raw: AppointmentInput,
) {
  ctx.require("care.edit");
  const input = appointmentInput.parse(raw);
  return ctx.run(async (tx) => {
    const { a, c } = await visibleAppointment(tx, ctx, id);
    if (a.status !== "scheduled")
      throw new ValidationError("Only an upcoming appointment can be changed.");
    if (input.counsellorId !== a.counsellorId)
      await assertCounsellor(tx, ctx, input.counsellorId, c);
    await assertFree(
      tx,
      ctx.orgId,
      input.counsellorId,
      input.startsAt,
      input.durationMinutes,
      id,
    );
    const moved =
      input.startsAt.getTime() !== a.startsAt.getTime() ||
      input.counsellorId !== a.counsellorId;
    await tx
      .update(careAppointments)
      // A new time (or counsellor) earns a fresh reminder.
      .set({ ...input, ...(moved ? { reminderSentAt: null } : {}) })
      .where(eq(careAppointments.id, id));
    if (moved)
      await announce(
        tx,
        ctx,
        a.caseId,
        id,
        input.counsellorId,
        input.startsAt,
        input.counsellorId === a.counsellorId ? "moved" : "booked",
      );
    return a.caseId;
  });
}

/** Done, missed or cancelled (or back to scheduled, to undo). */
export async function setAppointmentStatus(
  ctx: Ctx,
  id: string,
  status: AppointmentStatus,
) {
  ctx.require("care.edit");
  if (!APPOINTMENT_STATUSES.includes(status))
    throw new ValidationError("Choose what happened.");
  return ctx.run(async (tx) => {
    const { a } = await visibleAppointment(tx, ctx, id);
    if ((status === "done" || status === "missed") && a.startsAt > new Date())
      throw new ValidationError("This appointment hasn't happened yet.");
    if (status === "scheduled" && a.counsellorId)
      await assertFree(
        tx,
        ctx.orgId,
        a.counsellorId,
        a.startsAt,
        a.durationMinutes,
        id,
      );
    await tx
      .update(careAppointments)
      .set({ status })
      .where(eq(careAppointments.id, id));
    await audit(tx, ctx, {
      action: `care.appointment.${status}`,
      summary: `Marked a care appointment ${status}`,
      resourceType: "care_case",
      resourceId: a.caseId,
    });
    return a.caseId;
  });
}

const listFields = {
  id: careAppointments.id,
  caseId: careAppointments.caseId,
  startsAt: careAppointments.startsAt,
  durationMinutes: careAppointments.durationMinutes,
  mode: careAppointments.mode,
  location: careAppointments.location,
  status: careAppointments.status,
  counsellorId: careAppointments.counsellorId,
  counsellorName: users.name,
};

/** A case's appointments, soonest upcoming first, then the past (most recent first). */
export async function caseAppointments(ctx: Ctx, caseId: string) {
  return ctx.run(async (tx) => {
    await visibleCase(tx, ctx, caseId);
    const rows = await tx
      .select(listFields)
      .from(careAppointments)
      .leftJoin(users, eq(users.id, careAppointments.counsellorId))
      .where(
        and(
          eq(careAppointments.caseId, caseId),
          eq(careAppointments.organizationId, ctx.orgId),
        ),
      )
      .orderBy(desc(careAppointments.startsAt));
    const now = Date.now();
    const upcoming = rows
      .filter(
        (r) =>
          r.status === "scheduled" &&
          r.startsAt.getTime() + r.durationMinutes * 60_000 > now,
      )
      .reverse();
    const past = rows.filter((r) => !upcoming.includes(r));
    return { upcoming, past };
  });
}

/**
 * Appointments across the care cases the viewer can see: upcoming ones, plus past ones still
 * marked "scheduled" (so someone records what happened). `mine` keeps only the viewer's.
 */
export async function listAppointments(
  ctx: Ctx,
  opts: { mine?: boolean; days?: number } = {},
) {
  const v = careVisibility(ctx);
  if (!v) throw new ForbiddenError();
  const until = new Date(Date.now() + (opts.days ?? 60) * 86_400_000);
  return ctx.run((tx) =>
    tx
      .select({
        ...listFields,
        title: careCases.title,
        firstName: people.firstName,
        lastName: people.lastName,
        preferredName: people.preferredName,
      })
      .from(careAppointments)
      .innerJoin(careCases, eq(careCases.id, careAppointments.caseId))
      .innerJoin(people, eq(people.id, careCases.personId))
      .leftJoin(users, eq(users.id, careAppointments.counsellorId))
      .where(
        and(
          v,
          isNull(careCases.deletedAt),
          eq(careAppointments.status, "scheduled"),
          lt(careAppointments.startsAt, until),
          // Past ones only from the last fortnight: older ones are history.
          gte(
            careAppointments.startsAt,
            new Date(Date.now() - 14 * 86_400_000),
          ),
          opts.mine && ctx.userId
            ? eq(careAppointments.counsellorId, ctx.userId)
            : undefined,
        ),
      )
      .orderBy(asc(careAppointments.startsAt))
      .limit(200),
  );
}

/**
 * The reminder: each appointment starting in the next 24 hours reminds its counsellor and the
 * case's carer once. Sent again if the time moves.
 */
export async function sendAppointmentReminders(ctx: Ctx) {
  return ctx.run(async (tx) => {
    const now = new Date();
    const due = await tx
      .select({
        a: careAppointments,
        assignedToId: careCases.assignedToId,
        firstName: people.firstName,
        lastName: people.lastName,
        preferredName: people.preferredName,
      })
      .from(careAppointments)
      .innerJoin(careCases, eq(careCases.id, careAppointments.caseId))
      .innerJoin(people, eq(people.id, careCases.personId))
      .where(
        and(
          eq(careAppointments.organizationId, ctx.orgId),
          eq(careAppointments.status, "scheduled"),
          isNull(careAppointments.reminderSentAt),
          isNull(careCases.deletedAt),
          gte(careAppointments.startsAt, now),
          lt(
            careAppointments.startsAt,
            new Date(now.getTime() + 24 * 3600_000),
          ),
        ),
      )
      .limit(100);
    if (!due.length) return 0;
    const cal = await churchCalendar(tx, ctx.orgId);
    let sent = 0;
    for (const { a, assignedToId, ...p } of due) {
      const day = todayIn(cal.timezone, a.startsAt);
      const when = `${day === cal.today ? "today" : day === addDays(cal.today, 1) ? "tomorrow" : formatInZone(a.startsAt, cal.timezone, { weekday: "long" })} at ${formatInZone(a.startsAt, cal.timezone, { hour: "numeric", minute: "2-digit" })}`;
      const recipients = [
        ...new Set(
          [a.counsellorId, assignedToId].filter((x): x is string => !!x),
        ),
      ];
      const valid = recipients.length
        ? await tx
            .select({ id: users.id })
            .from(users)
            .where(inArray(users.id, recipients))
        : [];
      for (const r of valid) {
        await notify(tx, ctx.orgId, {
          userId: r.id,
          type: "care.appointment",
          title: `Care appointment with ${displayName(p)} ${when}`,
          body: [
            APPOINTMENT_MODES.find((m) => m.key === a.mode)?.label,
            a.location,
          ]
            .filter(Boolean)
            .join(" · "),
          href: `/care/${a.caseId}#appointment-${a.id}`,
        });
        sent++;
      }
      await tx
        .update(careAppointments)
        .set({ reminderSentAt: now })
        .where(eq(careAppointments.id, a.id));
    }
    return sent;
  });
}

type Row = Awaited<ReturnType<typeof caseAppointments>>["upcoming"][number];

/**
 * Appointments ready for the page: times in the church's zone, and a WhatsApp reminder for the
 * person that says nothing about why they're meeting.
 */
export function presentAppointments(
  rows: Row[],
  opts: {
    timezone: string;
    churchName: string;
    firstName: string;
    waNumber: string | null;
  },
) {
  const now = Date.now();
  return rows.map((r) => {
    const end = new Date(r.startsAt.getTime() + r.durationMinutes * 60_000);
    const when = `${formatInZone(r.startsAt, opts.timezone)}–${formatInZone(end, opts.timezone, { hour: "numeric", minute: "2-digit" })}`;
    const where =
      r.mode === "in_person" && r.location
        ? ` at ${r.location}`
        : r.mode === "video"
          ? ` by video call${r.location ? ` (${r.location})` : ""}`
          : r.mode === "phone"
            ? " by phone"
            : "";
    const text = `Hello ${opts.firstName}, a reminder of our meeting on ${formatInZone(r.startsAt, opts.timezone, { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" })}${where}. ${opts.churchName}`;
    return {
      id: r.id,
      when,
      mode: r.mode,
      location: r.location,
      counsellorName: r.counsellorName,
      status: r.status,
      past: r.startsAt.getTime() <= now,
      values: {
        startsAt: toLocalInput(r.startsAt, opts.timezone),
        durationMinutes: r.durationMinutes,
        mode: r.mode,
        location: r.location,
        counsellorId: r.counsellorId,
      },
      remindHref:
        opts.waNumber && r.status === "scheduled"
          ? `https://wa.me/${opts.waNumber}?text=${encodeURIComponent(text)}`
          : null,
    };
  });
}
