/** Push notifications: keys, devices, which alerts are pushed, privacy on the lock screen, and dead devices. */
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { runAsSystem, runInTenant } from "@/server/db";
import { pushSubscriptions, scheduledJobs } from "@/server/db/schema";
import { ValidationError } from "@/server/errors";
import { getPreferences, notify, savePreferences } from "@/server/services/notifications";
import * as push from "@/server/services/push";
import { makeChurch } from "../support/factory";

const sendNotification = vi.hoisted(() => vi.fn());
vi.mock("web-push", () => ({ default: { sendNotification } }));
beforeEach(() => sendNotification.mockReset());

let n = 0;
const device = (label = "Chrome on Windows") => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/test-${Date.now()}-${++n}`,
  keys: { p256dh: "B".repeat(87), auth: "A".repeat(22) },
  label,
});
const jobs = (orgId: string) =>
  runInTenant(orgId, null, (tx) => tx.select().from(scheduledJobs).where(and(eq(scheduledJobs.organizationId, orgId), eq(scheduledJobs.kind, "notification_push"))));

describe("push notifications", () => {
  it("derives stable signing keys from the server secret", () => {
    const k = push.vapidKeys();
    expect(k).not.toBeNull();
    expect(Buffer.from(k!.publicKey, "base64url")).toHaveLength(65);
    expect(Buffer.from(k!.privateKey, "base64url")).toHaveLength(32);
    expect(push.vapidKeys()).toEqual(k);
  });

  it("only accepts real browser push services, and keeps devices per person", async () => {
    const C = await makeChurch("Push Devices");
    for (const endpoint of ["http://fcm.googleapis.com/x", "https://169.254.169.254/latest", "https://evil.example/fcm.googleapis.com"]) {
      await expect(push.addPushDevice(C.owner, { ...device(), endpoint })).rejects.toThrow();
    }
    const d = device("Safari on iPhone");
    await push.addPushDevice(C.owner, d);
    await push.addPushDevice(C.owner, d); // Same browser again: no duplicate.
    expect((await push.listPushDevices(C.owner)).map((x) => x.label)).toEqual(["Safari on iPhone"]);

    // A different person signs in on that browser: the device moves to them.
    const other = await C.member("followup_team", "Other Person");
    await push.addPushDevice(other, d);
    expect(await push.listPushDevices(C.owner)).toEqual([]);
    expect(await push.listPushDevices(other)).toHaveLength(1);

    // You can only remove your own.
    const [mine] = await push.listPushDevices(other);
    await push.removePushDevice(C.owner, { id: mine!.id });
    expect(await push.listPushDevices(other)).toHaveLength(1);
    await push.removePushDevice(other, { id: mine!.id });
    expect(await push.listPushDevices(other)).toEqual([]);
  });

  it("queues a push only when you have a device and haven't switched that alert off", async () => {
    const C = await makeChurch("Push Queue");
    const alert = (type: "followup.assigned" | "celebrations.today") =>
      runInTenant(C.orgId, null, (tx) => notify(tx, C.orgId, { userId: C.owner.userId, type, title: "Ada is yours to follow up", href: "/people/1" }));

    await alert("followup.assigned");
    expect(await jobs(C.orgId)).toHaveLength(0); // No device yet.

    await push.addPushDevice(C.owner, device());
    await alert("followup.assigned");
    expect(await jobs(C.orgId)).toHaveLength(1);

    const prefs = await getPreferences(C.owner);
    await savePreferences(C.owner, { ...prefs, "celebrations.today": { ...prefs["celebrations.today"]!, push: false } });
    await alert("celebrations.today");
    expect(await jobs(C.orgId)).toHaveLength(1);

    // Saving from a device without the Push column keeps that choice.
    const { push: _omit, ...rest } = prefs["celebrations.today"]!;
    void _omit;
    await savePreferences(C.owner, { "celebrations.today": rest });
    expect((await getPreferences(C.owner))["celebrations.today"]!.push).toBe(false);
  });

  it("sends a lock-screen-safe alert that opens the right page, and forgets devices that are gone", async () => {
    const C = await makeChurch("Push Send");
    await expect(push.sendTestPush(C.owner)).rejects.toBeInstanceOf(ValidationError);
    const a = device("Chrome on Android");
    const b = device("Edge on Windows");
    await push.addPushDevice(C.owner, a);
    await push.addPushDevice(C.owner, b);

    sendNotification.mockResolvedValueOnce({ statusCode: 201 }).mockRejectedValueOnce(Object.assign(new Error("Gone"), { statusCode: 410 }));
    const r = await push.deliverPush(C.orgId, { userId: C.owner.userId, type: "care.escalated", title: "Care case escalated to you: Bola Secret", href: "/care/abc" });
    expect(r.sent).toBe(1);
    const payloads = sendNotification.mock.calls.map((c) => JSON.parse(c[1] as string));
    expect(payloads[0]).toMatchObject({ title: "A care case was escalated to you.", url: `/w/${C.owner.org.slug}/care/abc` });
    expect(JSON.stringify(payloads)).not.toContain("Bola");
    expect(sendNotification.mock.calls[0]![2]).toMatchObject({ vapidDetails: { publicKey: push.vapidKeys()!.publicKey } });
    // The device that answered 410 is removed; the other one remembers when it last got an alert.
    const left = await runAsSystem((tx) => tx.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, C.owner.userId)));
    expect(left).toHaveLength(1);
    expect(left[0]!.lastSentAt).not.toBeNull();

    sendNotification.mockResolvedValueOnce({ statusCode: 201 });
    expect(await push.sendTestPush(C.owner)).toBe(1);
  });
});
