/** WhatsApp alerts for the team: the member's number, preferences, which alerts qualify, and what is sent. */
import { and, eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runAsSystem, runInTenant } from "@/server/db";
import { scheduledJobs, users } from "@/server/db/schema";
import { ValidationError } from "@/server/errors";
import { connectWhatsApp } from "@/server/services/admin";
import { getPreferences, notify, savePreferences } from "@/server/services/notifications";
import * as wa from "@/server/services/team-whatsapp";
import { makeChurch } from "../support/factory";

const sent: Record<string, unknown>[] = [];
function mockGraph(responses: { ok: boolean; json: unknown }[]) {
  sent.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body));
      const r = responses.shift() ?? { ok: true, json: { messages: [{ id: "wamid.x" }] } };
      return { ok: r.ok, status: r.ok ? 200 : 400, json: async () => r.json } as Response;
    }),
  );
}
afterEach(() => vi.unstubAllGlobals());

const jobsFor = (orgId: string) =>
  runInTenant(orgId, null, (tx) => tx.select().from(scheduledJobs).where(and(eq(scheduledJobs.organizationId, orgId), eq(scheduledJobs.kind, "notification_whatsapp"))));

const allOn = (types: string[]) => Object.fromEntries(types.map((t) => [t, { inApp: true, email: false, whatsapp: true }]));

describe("team WhatsApp alerts", () => {
  it("saves your number in international form, and clears it", async () => {
    const C = await makeChurch("TeamWA Number");
    expect(await wa.saveMyWhatsAppNumber(C.owner, "+234 803 444 5555")).toBe("+2348034445555");
    expect((await wa.teamWhatsAppStatus(C.owner)).phone).toBe("+2348034445555");
    await expect(wa.saveMyWhatsAppNumber(C.owner, "12")).rejects.toBeInstanceOf(ValidationError);
    expect(await wa.saveMyWhatsAppNumber(C.owner, "")).toBeNull();
    const [u] = await runAsSystem((tx) => tx.select({ phone: users.phone }).from(users).where(eq(users.id, C.owner.userId)));
    expect(u!.phone).toBeNull();
  });

  it("queues WhatsApp only for alerts that qualify and that you switched on", async () => {
    const C = await makeChurch("TeamWA Queue");
    await savePreferences(C.owner, allOn(["followup.assigned", "care.escalated", "celebrations.today"]));
    expect((await getPreferences(C.owner))["followup.assigned"]!.whatsapp).toBe(true);
    await runInTenant(C.orgId, null, async (tx) => {
      await notify(tx, C.orgId, { userId: C.owner.userId, type: "followup.assigned", title: "Ada is yours to follow up", href: "/people/1" });
      await notify(tx, C.orgId, { userId: C.owner.userId, type: "care.escalated", title: "Care case escalated to you: Bola", href: "/care/1" });
      // Birthdays aren't a WhatsApp alert, even if the preference says so.
      await notify(tx, C.orgId, { userId: C.owner.userId, type: "celebrations.today", title: "Birthdays today" });
      // Switched off by default.
      await notify(tx, C.orgId, { userId: C.owner.userId, type: "prayer.assigned", title: "A prayer request was assigned to you" });
    });
    expect((await jobsFor(C.orgId)).map((j) => j.payload.type).sort()).toEqual(["care.escalated", "followup.assigned"]);
  });

  it("sends from the church's WhatsApp to your number, with a link, and keeps care private", async () => {
    const C = await makeChurch("TeamWA Send");
    const p = { userId: C.owner.userId, type: "care.escalated", title: "Care case escalated to you: Bola Secret", href: "/care/abc" };
    expect(await wa.deliverTeamWhatsApp(C.orgId, p)).toMatch(/No WhatsApp number/);
    await wa.saveMyWhatsAppNumber(C.owner, "+2348034445555");
    expect(await wa.deliverTeamWhatsApp(C.orgId, p)).toMatch(/isn't connected/);

    await connectWhatsApp(C.owner, { accessToken: "x".repeat(30), phoneNumberId: "1234567", templateName: "church_message", templateLanguage: "en", verify: false });
    mockGraph([{ ok: true, json: { messages: [{ id: "wamid.1" }] } }]);
    expect(await wa.deliverTeamWhatsApp(C.orgId, p)).toBeNull();
    expect(sent[0]).toMatchObject({ to: "2348034445555", type: "text" });
    const text = (sent[0] as { text: { body: string } }).text.body;
    expect(text).toContain("A care case was escalated to you.");
    expect(text).not.toContain("Bola");
    expect(text).toContain(`/w/${C.owner.org.slug}/care/abc`);

    // Outside the 24-hour window, the approved template carries it.
    mockGraph([{ ok: false, json: { error: { code: 131047 } } }, { ok: true, json: { messages: [{ id: "wamid.2" }] } }]);
    expect(await wa.deliverTeamWhatsApp(C.orgId, { ...p, type: "followup.assigned", title: "Ada is yours to follow up", href: "/people/1" })).toBeNull();
    expect(sent[1]).toMatchObject({ type: "template", template: { name: "church_message" } });
    expect(JSON.stringify(sent[1])).toContain("Ada is yours to follow up");

    // A test send uses the same path, and explains failures.
    mockGraph([{ ok: false, json: { error: { code: 131047 } } }, { ok: false, json: { error: { code: 132001 } } }]);
    await expect(wa.sendMyWhatsAppTest(C.owner)).rejects.toBeInstanceOf(ValidationError);
  });
});
