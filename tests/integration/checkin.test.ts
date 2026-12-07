/** QR self check-in: open/close, phone lookup (one person, a family, unknown), first-timers, and safety. */
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { runInTenant } from "@/server/db";
import { attendance, people, serviceOccurrences } from "@/server/db/schema";
import { ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";
import * as att from "@/server/services/attendance";
import { churchCalendar } from "@/server/services/calendar";
import * as checkin from "@/server/services/checkin";
import { createPerson } from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

let C: TestChurch;
let today: string;
beforeAll(async () => {
  C = await makeChurch("Checkin");
  today = (await runInTenant(C.orgId, null, (tx) => churchCalendar(tx, C.orgId))).today;
});

async function todaysService(Ch: TestChurch = C) {
  const svc = (await att.listServices(Ch.owner))[0]!;
  return att.openOccurrence(Ch.owner, svc.id, today);
}
const present = (occId: string) =>
  runInTenant(C.orgId, null, (tx) => tx.select({ personId: attendance.personId, by: attendance.recordedById }).from(attendance).where(eq(attendance.occurrenceId, occId)));

describe("self check-in", () => {
  it("opens with a link for today, reuses it, and closes", async () => {
    const occ = await todaysService();
    const { token } = await checkin.openCheckin(C.owner, occ);
    expect(token).toMatch(/^[A-Za-z0-9_-]{24}$/);
    expect((await checkin.openCheckin(C.owner, occ)).token).toBe(token);
    expect(await checkin.publicCheckin(C.orgId, token)).toMatchObject({ id: occ, serviceName: "Sunday Service" });
    expect((await checkin.checkinStatus(C.owner, occ)).open).toBe(true);

    await checkin.closeCheckin(C.owner, occ);
    expect(await checkin.publicCheckin(C.orgId, token)).toBeNull();
    await expect(checkin.checkInByPhone(C.orgId, token, "08031234567")).rejects.toBeInstanceOf(NotFoundError);
    // Reopening brings the same link back.
    expect((await checkin.openCheckin(C.owner, occ)).token).toBe(token);
  });

  it("refuses past services and people without attendance permission", async () => {
    const svc = (await att.listServices(C.owner))[0]!;
    const past = await att.openOccurrence(C.owner, svc.id, addDays(today, -7));
    await expect(checkin.openCheckin(C.owner, past)).rejects.toBeInstanceOf(ValidationError);
    const viewer = await C.member("followup_team", "No Attendance");
    await expect(checkin.openCheckin(viewer, await todaysService())).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("checks in one person by phone in any format, once, recorded as self check-in", async () => {
    const occ = await todaysService();
    const { token } = await checkin.openCheckin(C.owner, occ);
    const p = await createPerson(C.owner, { firstName: "Tolu", lastName: "Private", phone: "+234 803 111 2222" });

    const r = await checkin.checkInByPhone(C.orgId, token, "0803 111 2222");
    expect(r).toEqual({ kind: "checked_in", names: ["Tolu"], already: false, service: "Sunday Service" });
    expect(JSON.stringify(r)).not.toContain("Private");
    expect(await checkin.checkInByPhone(C.orgId, token, "08031112222")).toMatchObject({ kind: "checked_in", already: true });

    const rows = (await present(occ)).filter((a) => a.personId === p.id);
    expect(rows).toEqual([{ personId: p.id, by: null }]);
    expect((await checkin.checkinStatus(C.owner, occ)).selfCount).toBeGreaterThanOrEqual(1);
  });

  it("a shared family number asks who's here, and only that family can be checked in", async () => {
    const occ = await todaysService();
    const { token } = await checkin.openCheckin(C.owner, occ);
    const mum = await createPerson(C.owner, { firstName: "Mum", phone: "08035550303" });
    const kid = await createPerson(C.owner, { firstName: "Kid", phone: "+2348035550303" });
    const stranger = await createPerson(C.owner, { firstName: "Stranger", phone: "08039990000" });

    const r = await checkin.checkInByPhone(C.orgId, token, "08035550303");
    expect(r.kind).toBe("choose");
    expect(r.kind === "choose" && r.people.map((p) => p.firstName)).toEqual(["Kid", "Mum"]);

    await expect(checkin.checkInPeople(C.orgId, token, "08035550303", [stranger.id])).rejects.toBeInstanceOf(ValidationError);
    await expect(checkin.checkInPeople(C.orgId, token, "08035550303", [])).rejects.toBeInstanceOf(ValidationError);
    const done = await checkin.checkInPeople(C.orgId, token, "08035550303", [mum.id, kid.id, stranger.id]);
    expect(done).toMatchObject({ kind: "checked_in", names: ["Kid", "Mum"] });
    const ids = (await present(occ)).map((a) => a.personId);
    expect(ids).toEqual(expect.arrayContaining([mum.id, kid.id]));
    expect(ids).not.toContain(stranger.id);
  });

  it("an unknown number becomes a first-timer: a visitor with follow-up, marked present", async () => {
    const occ = await todaysService();
    const { token } = await checkin.openCheckin(C.owner, occ);
    expect(await checkin.checkInByPhone(C.orgId, token, "08037770707")).toEqual({ kind: "unknown" });
    await expect(checkin.checkInFirstTimer(C.orgId, token, { firstName: "", lastName: "", phone: "08037770707", email: "", whatsappOptIn: false })).rejects.toThrow();

    const r = await checkin.checkInFirstTimer(C.orgId, token, { firstName: "New", lastName: "Comer", phone: "08037770707", email: "", whatsappOptIn: true });
    expect(r).toMatchObject({ kind: "checked_in", names: ["New"] });
    const [p] = await runInTenant(C.orgId, null, (tx) => tx.select().from(people).where(and(eq(people.organizationId, C.orgId), eq(people.firstName, "New"))));
    expect(p).toMatchObject({ lastName: "Comer", status: "visitor", firstVisitAt: today, whatsappOptIn: true });
    expect((await present(occ)).map((a) => a.personId)).toContain(p!.id);
    // Next time, the same number checks them straight in.
    expect(await checkin.checkInByPhone(C.orgId, token, "0803 777 0707")).toMatchObject({ kind: "checked_in", already: true });
  });

  it("a token only works for its own church, and bad tokens are rejected", async () => {
    const occ = await todaysService();
    const { token } = await checkin.openCheckin(C.owner, occ);
    const other = await makeChurch("Checkin Other");
    expect(await checkin.publicCheckin(other.orgId, token)).toBeNull();
    expect(await checkin.publicCheckin(C.orgId, "short")).toBeNull();
    expect(await checkin.publicCheckin(C.orgId, "x".repeat(24))).toBeNull();
    // An expired window closes the link even if nobody pressed "close".
    await runInTenant(C.orgId, null, (tx) => tx.update(serviceOccurrences).set({ checkinUntil: new Date(Date.now() - 1000) }).where(eq(serviceOccurrences.id, occ)));
    expect(await checkin.publicCheckin(C.orgId, token)).toBeNull();
  });
});
