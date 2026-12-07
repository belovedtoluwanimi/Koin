/** Messaging consent: WhatsApp opt-in, STOP / START replies, email unsubscribe. */
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { runInTenant } from "@/server/db";
import { integrations, messages, people, scheduledJobs } from "@/server/db/schema";
import { encryptJson } from "@/server/encryption";
import * as bc from "@/server/services/broadcasts";
import { applyWhatsAppKeyword, consentKeyword, consentProblem, readUnsubscribeToken, unsubscribeEmail, unsubscribeUrl } from "@/server/services/consent";
import { deliverMessage } from "@/server/services/messaging";
import * as peopleSvc from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

let C: TestChurch;
beforeAll(async () => {
  C = await makeChurch("Consent");
});

const person = (id: string) => runInTenant(C.orgId, null, async (tx) => (await tx.select().from(people).where(eq(people.id, id)))[0]!);

describe("consent rules", () => {
  it("recognises STOP and START replies, and nothing else", () => {
    for (const w of ["STOP", "stop", " Stop! ", "Unsubscribe", "STOP ALL"]) expect(consentKeyword(w)).toBe("stop");
    for (const w of ["START", "start.", "Subscribe"]) expect(consentKeyword(w)).toBe("start");
    for (const w of ["Please don't stop praying for me", "stopping by on Sunday", "Amen", ""]) expect(consentKeyword(w)).toBeNull();
  });

  it("explains why someone can't be messaged", () => {
    const base = { firstName: "Ada", whatsappOptIn: true, whatsappOptOutAt: null, emailOptOutAt: null };
    expect(consentProblem(base, "whatsapp")).toBeNull();
    expect(consentProblem({ ...base, whatsappOptIn: false }, "whatsapp")).toMatch(/hasn't agreed/);
    expect(consentProblem({ ...base, whatsappOptOutAt: new Date() }, "whatsapp")).toMatch(/replied STOP/);
    expect(consentProblem({ ...base, emailOptOutAt: new Date() }, "email")).toMatch(/unsubscribed/);
    expect(consentProblem({ ...base, whatsappOptIn: false }, "email")).toBeNull();
  });
});

describe("STOP and START on WhatsApp", () => {
  it("STOP opts out everyone with that number (however it was typed); START opts them back in", async () => {
    const a = await peopleSvc.createPerson(C.owner, { firstName: "Mum", phone: "0803 555 1212", whatsappOptIn: true });
    const b = await peopleSvc.createPerson(C.owner, { firstName: "Son", phone: "+234 803 555 1212", whatsappOptIn: true });
    const other = await peopleSvc.createPerson(C.owner, { firstName: "Other", phone: "+234 803 555 9999", whatsappOptIn: true });

    expect(await runInTenant(C.orgId, null, (tx) => applyWhatsAppKeyword(tx, C.orgId, "2348035551212", "stop"))).toBe(2);
    for (const id of [a.id, b.id]) {
      const p = await person(id);
      expect(p.whatsappOptIn).toBe(false);
      expect(p.whatsappOptOutAt).toBeInstanceOf(Date);
    }
    expect((await person(other.id)).whatsappOptIn).toBe(true);

    // The team can't switch them back on by editing the profile…
    await peopleSvc.updatePerson(C.owner, a.id, { whatsappOptIn: true });
    expect((await person(a.id)).whatsappOptIn).toBe(false);

    // …only their own START does.
    await runInTenant(C.orgId, null, (tx) => applyWhatsAppKeyword(tx, C.orgId, "2348035551212", "start"));
    const back = await person(a.id);
    expect(back.whatsappOptIn).toBe(true);
    expect(back.whatsappOptOutAt).toBeNull();
  });

  it("a message queued before STOP is not delivered", async () => {
    const p = await peopleSvc.createPerson(C.owner, { firstName: "Late", phone: "+234 803 555 3434", whatsappOptIn: true });
    const [m] = await runInTenant(C.orgId, null, (tx) =>
      tx.insert(messages).values({ organizationId: C.orgId, personId: p.id, channel: "whatsapp", toAddress: "2348035553434", body: "Hi", status: "queued" }).returning(),
    );
    await runInTenant(C.orgId, null, (tx) => applyWhatsAppKeyword(tx, C.orgId, "2348035553434", "stop"));
    await deliverMessage(C.orgId, m!.id);
    const [after] = await runInTenant(C.orgId, null, (tx) => tx.select().from(messages).where(eq(messages.id, m!.id)));
    expect(after!.status).toBe("not_sent");
    expect(after!.statusReason).toMatch(/replied STOP/);
  });
});

describe("broadcasts respect consent", () => {
  it("leaves out people who haven't agreed, and says how many", async () => {
    const tag = `consent-${Date.now()}`;
    await peopleSvc.createPerson(C.owner, { firstName: "Yes", phone: "+234 803 600 0001", whatsappOptIn: true, tags: [tag] });
    await peopleSvc.createPerson(C.owner, { firstName: "No", phone: "+234 803 600 0002", whatsappOptIn: false, tags: [tag] });
    const preview = await bc.previewBroadcast(C.owner, { channel: "whatsapp", audience: { statuses: [], tag } });
    expect(preview.matched).toBe(2);
    expect(preview.reachable).toBe(1);
    expect(preview.noConsent).toBe(1);

    const b = await bc.createBroadcast(C.owner, { name: "Consent test", channel: "whatsapp", body: "Hi", audience: { statuses: [], tag } });
    expect(b.count).toBe(1);

    const tag2 = `${tag}-none`;
    await peopleSvc.createPerson(C.owner, { firstName: "Nope", phone: "+234 803 600 0003", tags: [tag2] });
    await expect(bc.createBroadcast(C.owner, { name: "Nobody", channel: "whatsapp", body: "Hi", audience: { statuses: [], tag: tag2 } })).rejects.toThrow(/agreed to receive WhatsApp/);
  });
});

describe("email unsubscribe links", () => {
  it("are signed, and unsubscribe only the person they were made for", async () => {
    const p = await peopleSvc.createPerson(C.owner, { firstName: "Mail", email: `mail-${Date.now()}@example.test` });
    const url = unsubscribeUrl(p.id)!;
    expect(url).toMatch(/\/unsubscribe\/[0-9a-f-]{36}\.[\w-]+$/);
    const token = url.split("/unsubscribe/")[1]!;
    expect(readUnsubscribeToken(token)).toBe(p.id);
    expect(readUnsubscribeToken(`${p.id}.forged`)).toBeNull();
    expect(readUnsubscribeToken(token.replace(p.id, "00000000-0000-4000-8000-000000000000"))).toBeNull();

    expect(await unsubscribeEmail(token)).toBe(true);
    expect((await person(p.id)).emailOptOutAt).toBeInstanceOf(Date);
    await unsubscribeEmail(token, true);
    expect((await person(p.id)).emailOptOutAt).toBeNull();
  });
});

describe("automatic broadcasts", () => {
  it("queue one message and one delivery job per person who agreed, in one go", async () => {
    const W = await makeChurch("Broadcast batch");
    await runInTenant(W.orgId, null, (tx) =>
      tx.insert(integrations).values({ organizationId: W.orgId, provider: "whatsapp", status: "connected", encryptedConfig: encryptJson({ accessToken: "test", phoneNumberId: "000" }) }),
    );
    const tag = "batch";
    for (let i = 0; i < 12; i++) {
      await peopleSvc.createPerson(W.owner, { firstName: `P${i}`, phone: `+234 803 900 ${String(1000 + i)}`, whatsappOptIn: i % 4 !== 0, tags: [tag] });
    }
    const b = await bc.createBroadcast(W.owner, { name: "Batch", channel: "whatsapp", body: "Hi {{first_name}}", audience: { statuses: [], tag } });
    expect(b.automatic).toBe(true);
    expect(b.count).toBe(9);
    expect(b.noConsent).toBe(3);
    const queued = await runInTenant(W.orgId, null, (tx) => tx.select().from(messages).where(eq(messages.broadcastId, b.id)));
    expect(queued).toHaveLength(9);
    expect(queued.every((m) => m.status === "queued" && /^Hi P\d+$/.test(m.body))).toBe(true);
    const jobs = await runInTenant(W.orgId, null, (tx) => tx.select().from(scheduledJobs).where(eq(scheduledJobs.organizationId, W.orgId)));
    const forThese = jobs.filter((j) => queued.some((m) => m.id === j.payload.messageId));
    expect(forThese).toHaveLength(9);
  });
});
