/** Volunteer rotas: teams, asking people to serve, their answers, dates away, reminders and the order of service. */
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { addDays, lastWeekday, todayIn, weekdayOf } from "@/lib/dates";
import { loadOrgContext } from "@/server/authz/context";
import { runAsSystem, runInTenant } from "@/server/db";
import { messages, notifications, organizationMemberships, serveAssignments, services } from "@/server/db/schema";
import { createPerson } from "@/server/services/people";
import * as serving from "@/server/services/serving";
import { makeChurch, type TestChurch } from "../support/factory";

const today = (C: TestChurch) => todayIn(C.owner.org.timezone);
const nextSunday = (C: TestChurch, weeks = 1) => addDays(lastWeekday(today(C), 0), 7 * weeks);
const sundayService = async (C: TestChurch) =>
  (await runInTenant(C.orgId, null, (tx) => tx.select().from(services).where(eq(services.organizationId, C.orgId))))[0]!;

/** A team member who has only "View rotas" (so they can schedule only a team they lead). */
async function viewer(C: TestChurch, name: string) {
  const ctx = await C.member("prayer_team", name);
  await runAsSystem((tx) =>
    tx
      .update(organizationMemberships)
      .set({ grantedPermissions: ["serving.view"] })
      .where(and(eq(organizationMemberships.organizationId, C.orgId), eq(organizationMemberships.userId, ctx.userId!))),
  );
  return (await loadOrgContext(ctx.user, C.slug))!;
}

async function setup(name: string) {
  const C = await makeChurch(name);
  const leader = await viewer(C, "Usher Leader");
  const ushers = await serving.saveTeam(C.owner, null, { name: "Ushers", leaderId: leader.userId });
  const media = await serving.saveTeam(C.owner, null, { name: "Media" });
  const door = await serving.savePosition(C.owner, ushers, null, { name: "Door greeter", needed: 2 });
  const sound = await serving.savePosition(C.owner, media, null, { name: "Sound desk", needed: 1 });
  const ada = await createPerson(C.owner, { firstName: "Ada", lastName: "Usher", phone: "08031110001" });
  const ben = await createPerson(C.owner, { firstName: "Ben", lastName: "Usher" });
  const tolu = await createPerson(C.owner, { firstName: "Tolu", lastName: "Sound", email: "tolu@example.test" });
  await serving.addTeamMembers(C.owner, ushers, [ada.id, ben.id]);
  await serving.addTeamMembers(C.owner, media, [tolu.id]);
  const svc = await sundayService(C);
  return { C, leader, ushers, media, door, sound, ada, ben, tolu, svc };
}

const assignment = (C: TestChurch, id: string) =>
  runInTenant(C.orgId, null, async (tx) => (await tx.select().from(serveAssignments).where(eq(serveAssignments.id, id)))[0]!);

describe("serving rotas", () => {
  it("sets up teams and positions, and only managers create teams", async () => {
    const { C, leader, ushers } = await setup("Serve Teams");
    await expect(serving.saveTeam(C.owner, null, { name: "ushers" })).rejects.toThrow(/already a team/);
    await expect(serving.saveTeam(leader, null, { name: "Choir" })).rejects.toThrow(/permission/);
    const teams = await serving.listTeams(leader);
    expect(teams.map((t) => [t.name, t.canSchedule, t.members.length])).toEqual([
      ["Ushers", true, 2],
      ["Media", false, 1],
    ]);
    // The leader looks after their own team's positions, not anyone else's.
    await serving.savePosition(leader, ushers, null, { name: "Car park", needed: 3 });
    await expect(serving.savePosition(leader, teams[1]!.id, null, { name: "Camera", needed: 1 })).rejects.toThrow(/permission/);
  });

  it("asks people to serve, respecting membership, dates away and double-booking", async () => {
    const { C, leader, door, sound, ada, ben, tolu, svc } = await setup("Serve Assign");
    const sunday = nextSunday(C);
    await expect(serving.assign(C.owner, { serviceId: svc.id, date: sunday, positionId: door, personId: tolu.id })).rejects.toThrow(/Add them to Ushers first/);
    await expect(serving.assign(C.owner, { serviceId: svc.id, date: addDays(sunday, 1), positionId: door, personId: ada.id })).rejects.toThrow(/isn't held on that day/);
    await expect(serving.assign(C.owner, { serviceId: svc.id, date: addDays(sunday, -14), positionId: door, personId: ada.id })).rejects.toThrow(/already happened/);

    await serving.addBlockout(C.owner, ben.id, { startsOn: addDays(sunday, -1), endsOn: addDays(sunday, 1), reason: "Travelling" });
    await expect(serving.assign(C.owner, { serviceId: svc.id, date: sunday, positionId: door, personId: ben.id })).rejects.toThrow(/away that day \(Travelling\)/);

    const r = await serving.assign(leader, { serviceId: svc.id, date: sunday, positionId: door, personId: ada.id });
    expect(r).toMatchObject({ name: "Ada Usher", sent: false });
    expect(r.reason).toBeTruthy();
    await expect(serving.assign(C.owner, { serviceId: svc.id, date: sunday, positionId: door, personId: ada.id })).rejects.toThrow(/already serving/);
    // The Ushers leader can't schedule Media.
    await expect(serving.assign(leader, { serviceId: svc.id, date: sunday, positionId: sound, personId: tolu.id })).rejects.toThrow(/permission/);

    const rota = await serving.rotaFor(C.owner, svc.id, sunday);
    const ushersRota = rota.teams.find((t) => t.name === "Ushers")!;
    expect(ushersRota.positions[0]!.assigned).toEqual([expect.objectContaining({ name: "Ada Usher", status: "pending" })]);
    expect(ushersRota.members.find((m) => m.name === "Ben Usher")!.away).toBe("Travelling");
    expect(ushersRota.members.find((m) => m.name === "Ada Usher")!.serving).toMatch(/Already serving/);

    const weeks = await serving.upcomingRotas(C.owner);
    expect(weeks.filter((w) => w.serviceId === svc.id)).toHaveLength(8);
    expect(weeks.find((w) => w.date === sunday)).toMatchObject({ needed: 3, pending: 1, accepted: 0 });
  });

  it("lets the volunteer accept or decline from their link, and tells the leader when they can't", async () => {
    const { C, leader, door, ada, svc } = await setup("Serve Respond");
    const other = await makeChurch("Serve Elsewhere");
    const sunday = nextSunday(C, 2);
    const { id } = await serving.assign(C.owner, { serviceId: svc.id, date: sunday, positionId: door, personId: ada.id });
    const { token } = await assignment(C, id);

    expect(await serving.requestByToken(other.orgId, token)).toBeNull();
    await expect(serving.respond(other.orgId, token, "accept")).rejects.toThrow(/isn't valid/);
    expect(await serving.requestByToken(C.orgId, token)).toMatchObject({ name: "Ada", position: "Door greeter", team: "Ushers", status: "pending", date: sunday });

    await serving.respond(C.orgId, token, "accept");
    expect((await assignment(C, id)).status).toBe("accepted");
    await serving.respond(C.orgId, token, "decline", "Exams that week");
    expect(await assignment(C, id)).toMatchObject({ status: "declined", reply: "Exams that week" });
    const sent = await runInTenant(C.orgId, null, (tx) => tx.select().from(notifications).where(and(eq(notifications.userId, leader.userId!), eq(notifications.type, "serving.declined"))));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.title).toMatch(/Ada Usher can't serve as Door greeter/);

    // Dates away, added from the link, show up on their profile and can be removed there.
    await serving.addBlockoutByToken(C.orgId, token, { startsOn: addDays(sunday, 7), endsOn: addDays(sunday, 21), reason: "Holiday" });
    await expect(serving.addBlockoutByToken(C.orgId, token, { startsOn: sunday, endsOn: addDays(sunday, -1) })).rejects.toThrow(/can't be before/);
    const profile = await serving.personServing(C.owner, ada.id);
    expect(profile.away).toEqual([expect.objectContaining({ reason: "Holiday" })]);
    expect(profile.teams.map((t) => t.name)).toEqual(["Ushers"]);
    await serving.removeBlockout({ ctx: C.owner }, profile.away[0]!.id);
    expect((await serving.personServing(C.owner, ada.id)).away).toHaveLength(0);
  });

  it("reminds people two days before, once", async () => {
    const { C, door, ada } = await setup("Serve Remind");
    const day = addDays(today(C), serving.REMINDER_DAYS);
    const [midweek] = await runInTenant(C.orgId, null, (tx) => tx.insert(services).values({ organizationId: C.orgId, name: "Midweek", weekday: weekdayOf(day), time: "18:00" }).returning());
    await serving.assign(C.owner, { serviceId: midweek!.id, date: day, positionId: door, personId: ada.id });
    const before = await runInTenant(C.orgId, null, (tx) => tx.select().from(messages).where(eq(messages.personId, ada.id)));
    expect(await serving.sendServingReminders(C.owner)).toBe(1);
    expect(await serving.sendServingReminders(C.owner)).toBe(0);
    const after = await runInTenant(C.orgId, null, (tx) => tx.select().from(messages).where(eq(messages.personId, ada.id)));
    expect(after.length).toBe(before.length + 1);
    expect(after.at(-1)!.body).toMatch(/you've been asked to serve as Door greeter at Midweek/);
  });

  it("plans the order of service and copies last week's", async () => {
    const { C, leader, svc } = await setup("Serve Plan");
    const d1 = nextSunday(C);
    const d2 = nextSunday(C, 2);
    await expect(serving.savePlanItem(leader, svc.id, d1, null, { kind: "song", title: "x", minutes: "" })).rejects.toThrow(/permission/);
    const a = await serving.savePlanItem(C.owner, svc.id, d1, null, { kind: "song", title: "Great is Thy Faithfulness", minutes: "5", leader: "Choir" });
    await serving.savePlanItem(C.owner, svc.id, d1, null, { kind: "sermon", title: "The Good Shepherd", minutes: "40", leader: "Pastor" });
    await serving.movePlanItem(C.owner, a, "down");
    expect((await serving.rotaFor(C.owner, svc.id, d1)).items.map((i) => i.title)).toEqual(["The Good Shepherd", "Great is Thy Faithfulness"]);

    await expect(serving.copyPreviousPlan(C.owner, svc.id, d1)).rejects.toThrow(/already has items/);
    expect(await serving.copyPreviousPlan(C.owner, svc.id, d2)).toEqual({ from: d1, count: 2 });
    const copied = (await serving.rotaFor(C.owner, svc.id, d2)).items;
    expect(copied.map((i) => [i.kind, i.title, i.minutes])).toEqual([
      ["sermon", "The Good Shepherd", 40],
      ["song", "Great is Thy Faithfulness", 5],
    ]);
  });

  it("needs directory access to add people to a team", async () => {
    const { C, leader, ushers } = await setup("Serve Add Gate");
    const cara = await createPerson(C.owner, { firstName: "Cara", lastName: "Hidden" });
    // A team leader with only "View rotas" can't add (and so probe) people they can't see.
    await expect(serving.addTeamMembers(leader, ushers, [cara.id])).rejects.toThrow(/permission/);
    await runAsSystem((tx) =>
      tx
        .update(organizationMemberships)
        .set({ grantedPermissions: ["serving.view", "people.view"] })
        .where(and(eq(organizationMemberships.organizationId, C.orgId), eq(organizationMemberships.userId, leader.userId!))),
    );
    const withDirectory = (await loadOrgContext(leader.user, C.slug))!;
    expect(await serving.addTeamMembers(withDirectory, ushers, [cara.id])).toBe(1);
  });
});
