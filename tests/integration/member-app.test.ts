/** The member app: sign-in with a code, sessions kept apart from the team, and only the member's own data. */
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runInTenant } from "@/server/db";
import { announcements, donations, funds, groupMembers, groups, integrations, memberChangeRequests, messages, notifications, organizationSettings, people } from "@/server/db/schema";
import { encryptJson } from "@/server/encryption";
import { createPerson } from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

// A cookie jar and request headers standing in for Next's.
const jar = new Map<string, { value: string; path?: string }>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)!.value } : undefined),
    set: (name: string, value: string, opts?: { path?: string }) => jar.set(name, { value, path: opts?.path }),
    delete: (o: string | { name: string }) => jar.delete(typeof o === "string" ? o : o.name),
  }),
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9", "user-agent": "vitest" }),
}));
const mail: { to: string; subject: string; text: string }[] = [];
vi.mock("@/server/email", async (orig) => ({
  ...(await orig<typeof import("@/server/email")>()),
  emailConfigured: () => true,
  sendEmail: async (m: { to: string; subject: string; text: string }) => {
    mail.push(m);
    return { delivered: true };
  },
}));

const auth = await import("@/server/member/auth");
const data = await import("@/server/member/data");
const changes = await import("@/server/services/member-changes");

beforeEach(() => {
  jar.clear();
  mail.length = 0;
});
afterEach(() => vi.unstubAllGlobals());

const codeIn = (text: string) => text.match(/\b(\d{6})\b/)![1]!;
const linkIn = (text: string) => text.match(/login\/link\?t=([A-Za-z0-9_-]+)/)![1]!;

async function setupChurch(name: string) {
  const C = await makeChurch(name);
  return { C, church: (await auth.memberChurch(C.slug))! };
}
async function signIn(C: TestChurch, church: NonNullable<Awaited<ReturnType<typeof auth.memberChurch>>>, email: string) {
  const key = await auth.requestCode(church, email);
  expect(await auth.verifyCode(church, key, codeIn(mail.at(-1)!.text))).toBe(true);
  return (await auth.getMember(C.slug))!;
}

describe("member app sign-in", () => {
  it("sends a code only to someone in the directory, and never says who is", async () => {
    const { C, church } = await setupChurch("Member Signin");
    const p = await createPerson(C.owner, { firstName: "Ada", lastName: "Member", email: "ada@example.test" });

    const nobody = await auth.requestCode(church, "nobody@example.test");
    expect(nobody).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    expect(mail).toHaveLength(0);
    expect(await auth.verifyCode(church, nobody, "123456")).toBe(false);

    const key = await auth.requestCode(church, "ADA@example.test");
    expect(mail[0]).toMatchObject({ to: "ada@example.test", subject: expect.stringContaining(church.name) });
    const code = codeIn(mail[0]!.text);
    expect(await auth.verifyCode(church, key, code === "000000" ? "111111" : "000000")).toBe(false);
    expect(await auth.verifyCode(church, key, code)).toBe(true);
    expect(jar.get(auth.MEMBER_COOKIE)?.path).toBe(`/m/${C.slug}`);
    expect(await auth.getMember(C.slug)).toMatchObject({ personId: p.id, name: "Ada" });
    // A used code doesn't work again.
    expect(await auth.verifyCode(church, key, code)).toBe(false);

    await auth.signOutMember(C.slug);
    expect(await auth.getMember(C.slug)).toBeNull();
  });

  it("locks a code after five wrong tries, and the email link works once", async () => {
    const { C, church } = await setupChurch("Member Lock");
    await createPerson(C.owner, { firstName: "Ben", email: "ben@example.test" });
    const key = await auth.requestCode(church, "ben@example.test");
    const code = codeIn(mail[0]!.text);
    const wrong = code === "999999" ? "888888" : "999999";
    for (let i = 0; i < 5; i++) expect(await auth.verifyCode(church, key, wrong)).toBe(false);
    expect(await auth.verifyCode(church, key, code)).toBe(false);

    await auth.requestCode(church, "ben@example.test");
    const link = linkIn(mail.at(-1)!.text);
    expect(await auth.verifyLink(church, link)).toBe(true);
    expect(await auth.verifyLink(church, link)).toBe(false);
  });

  it("sends the code on WhatsApp for a phone number, counted but never stored", async () => {
    const { C, church } = await setupChurch("Member Phone");
    const p = await createPerson(C.owner, { firstName: "Chidi", phone: "0803 222 3344" });
    await runInTenant(C.orgId, null, (tx) =>
      tx.insert(integrations).values({ organizationId: C.orgId, provider: "whatsapp", status: "connected", encryptedConfig: encryptJson({ accessToken: "x".repeat(30), phoneNumberId: "12345" }) }),
    );
    const sent: { to: string; text?: { body: string } }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: { body?: string }) => {
        sent.push(JSON.parse(init!.body!));
        return { ok: true, status: 200, json: async () => ({ messages: [{ id: "wamid.1" }] }) } as Response;
      }),
    );
    const key = await auth.requestCode(church, "+234 803 222 3344");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe("2348032223344");
    const body = JSON.stringify(sent[0]);
    const code = body.match(/\b(\d{6})\b/)![1]!;
    const [m] = await runInTenant(C.orgId, null, (tx) => tx.select().from(messages).where(eq(messages.personId, p.id)));
    expect(m).toMatchObject({ channel: "whatsapp", body: "Member app sign-in code (hidden)" });
    expect(await auth.verifyCode(church, key, code)).toBe(true);
  });

  it("keeps each church's member sessions apart, and the app can be switched off", async () => {
    const { C, church } = await setupChurch("Member Apart");
    const { C: D } = await setupChurch("Member Other");
    await createPerson(C.owner, { firstName: "Dayo", email: "dayo@example.test" });
    await signIn(C, church, "dayo@example.test");
    // The same cookie means nothing to another church.
    expect(await auth.getMember(D.slug)).toBeNull();

    await runInTenant(C.orgId, null, (tx) => tx.update(organizationSettings).set({ memberAppEnabled: false }).where(eq(organizationSettings.organizationId, C.orgId)));
    expect(await auth.memberChurch(C.slug)).toBeNull();
  });
});

describe("member app data", () => {
  it("shows only what was sent to members, and only their own groups, prayers and giving", async () => {
    const { C, church } = await setupChurch("Member Data");
    const me = await createPerson(C.owner, { firstName: "Efe", email: "efe@example.test" });
    const other = await createPerson(C.owner, { firstName: "Other", email: "other@example.test" });
    await runInTenant(C.orgId, null, async (tx) => {
      await tx.insert(announcements).values([
        { organizationId: C.orgId, title: "Team only", body: "Staff meeting", isPublic: false },
        { organizationId: C.orgId, title: "Harvest Sunday", body: "Bring a friend", isPublic: true },
      ]);
      const [g] = await tx.insert(groups).values({ organizationId: C.orgId, name: "Lekki Fellowship", kind: "house_fellowship", meetingDay: "Wednesday" }).returning();
      await tx.insert(groups).values({ organizationId: C.orgId, name: "Not mine" });
      await tx.insert(groupMembers).values({ organizationId: C.orgId, groupId: g!.id, personId: me.id });
      const [f] = await tx.select().from(funds).where(eq(funds.organizationId, C.orgId)).limit(1);
      await tx.insert(donations).values([
        { organizationId: C.orgId, personId: me.id, fundId: f!.id, amountMinor: 500_000, receivedAt: `${new Date().getFullYear()}-01-05` },
        { organizationId: C.orgId, personId: other.id, fundId: f!.id, amountMinor: 900_000, receivedAt: `${new Date().getFullYear()}-01-05` },
      ]);
    });
    const m = await signIn(C, church, "efe@example.test");
    expect((await data.memberAnnouncements(m)).map((a) => a.title)).toEqual(["Harvest Sunday"]);
    expect((await data.memberGroups(m)).map((g) => g.name)).toEqual(["Lekki Fellowship"]);
    const giving = await data.memberGiving(m);
    expect(giving.rows).toHaveLength(1);
    expect(giving.totals).toEqual([{ currency: "NGN", total: 500_000 }]);

    await data.submitPrayer(m, { body: "Please pray for my exams", privacy: "private", urgent: false });
    const mine = await data.memberPrayers(m);
    expect(mine).toEqual([expect.objectContaining({ body: "Please pray for my exams", visibility: "private" })]);
  });

  it("shows announcements posted for the member app only, without WhatsApp", async () => {
    const { C, church } = await setupChurch("Member News");
    await createPerson(C.owner, { firstName: "Hauwa", email: "hauwa@example.test" });
    const { createAnnouncement } = await import("@/server/services/announcements");
    await createAnnouncement(C.owner, { title: "App only", body: "See you at the picnic", teamAudience: "none", memberApp: true }, null);
    await expect(createAnnouncement(C.owner, { title: "Nobody", body: "Goes nowhere", teamAudience: "none" }, null)).rejects.toThrow(/Choose who should get/);
    await createAnnouncement(C.owner, { title: "Team news", body: "Staff retreat" }, null);
    const m = await signIn(C, church, "hauwa@example.test");
    expect((await data.memberAnnouncements(m)).map((a) => a.title)).toEqual(["App only"]);
  });

  it("registers for events and cancels, within the event's places", async () => {
    const { C, church } = await setupChurch("Member Events");
    await createPerson(C.owner, { firstName: "Funke", email: "funke@example.test" });
    const { saveEvent } = await import("@/server/services/events");
    const start = new Date(Date.now() + 7 * 86_400_000);
    const local = start.toISOString().slice(0, 16);
    const eventId = await saveEvent(C.owner, null, { title: "Couples Dinner", startsAt: local, capacity: "3", isPublic: true, registrationOpen: true });
    const m = await signIn(C, church, "funke@example.test");
    await expect(data.registerForEvent(m, eventId, 3)).rejects.toThrow(/only 3 places|only 3/);
    await data.registerForEvent(m, eventId, 1);
    expect((await data.memberEvents(m)).find((e) => e.id === eventId)).toMatchObject({ registered: true, guests: 1 });
    await data.cancelEvent(m, eventId);
    expect((await data.memberEvents(m)).find((e) => e.id === eventId)).toMatchObject({ registered: false });
  });

  it("sends profile changes for approval, and the team applies or turns them down", async () => {
    const { C, church } = await setupChurch("Member Changes");
    const me = await createPerson(C.owner, { firstName: "Gbenga", email: "gbenga@example.test", city: "Ikeja" });
    const m = await signIn(C, church, "gbenga@example.test");
    const before = await data.memberProfile(m);
    const same = { preferredName: "", phone: "", email: "gbenga@example.test", address: "", city: "Ikeja", householdAddress: "", note: "" };
    await expect(data.requestProfileChange(m, same)).rejects.toThrow(/Nothing has changed/);
    await expect(data.requestProfileChange(m, { ...same, phone: "12" })).rejects.toThrow();
    expect(await data.requestProfileChange(m, { ...same, preferredName: "Gb", city: "Lekki", note: "We moved" })).toBe(2);
    expect((await data.memberProfile(m)).pending?.changes).toHaveLength(2);
    expect(before.person.city).toBe("Ikeja");

    const alerts = await runInTenant(C.orgId, null, (tx) => tx.select().from(notifications).where(and(eq(notifications.organizationId, C.orgId), eq(notifications.type, "member.change"))));
    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts[0]).toMatchObject({ userId: C.owner.userId, title: "Gbenga asked to update their details", href: "/people/changes" });
    expect(alerts[0]!.body).toContain("Preferred name, City");
    expect(alerts[0]!.body).not.toContain("Lekki");

    expect(await changes.pendingChangeCount(C.owner)).toBe(1);
    const [req] = await changes.listChangeRequests(C.owner);
    expect(req).toMatchObject({ name: "Gbenga", note: "We moved" });
    await changes.reviewChangeRequest(C.owner, req!.id, true);
    const [p] = await runInTenant(C.orgId, null, (tx) => tx.select().from(people).where(eq(people.id, me.id)));
    expect(p).toMatchObject({ preferredName: "Gb", city: "Lekki" });
    await expect(changes.reviewChangeRequest(C.owner, req!.id, false)).rejects.toThrow(/already been dealt with/);

    // A follow-up request, turned down: nothing changes.
    await data.requestProfileChange(m, { ...same, preferredName: "Gb", city: "Lekki", email: "new@example.test" });
    const [req2] = await changes.listChangeRequests(C.owner);
    await changes.reviewChangeRequest(C.owner, req2!.id, false);
    const [p2] = await runInTenant(C.orgId, null, (tx) => tx.select().from(people).where(eq(people.id, me.id)));
    expect(p2!.email).toBe("gbenga@example.test");
    const reqs = await runInTenant(C.orgId, null, (tx) => tx.select().from(memberChangeRequests).where(and(eq(memberChangeRequests.personId, me.id))));
    expect(reqs.map((r) => r.status).sort()).toEqual(["approved", "rejected"]);
  });
});
