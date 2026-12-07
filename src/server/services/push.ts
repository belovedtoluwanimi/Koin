import "server-only";
import { createECDH, hkdfSync } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import webpush from "web-push";
import { z } from "zod";
import { outsideAlertLine } from "@/lib/alert-text";
import type { OrgContext } from "@/server/authz/context";
import { runAsSystem } from "@/server/db";
import { organizations, pushSubscriptions } from "@/server/db/schema";
import { env } from "@/server/env";
import { ValidationError } from "@/server/errors";

/**
 * Push notifications to team members' phones and computers (the system
 * notification centre), through the browser's own push service.
 *
 * Signing keys (VAPID): VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY if set; otherwise
 * derived from ENCRYPTION_KEY, so no extra setup is needed and the keys stay
 * the same across deploys (changing them would silently break every device).
 */

let keys: { publicKey: string; privateKey: string } | null | undefined;

export function vapidKeys(): { publicKey: string; privateKey: string } | null {
  if (keys !== undefined) return keys;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (pub && priv) return (keys = { publicKey: pub, privateKey: priv });
  const secret = env().ENCRYPTION_KEY;
  if (!secret) return (keys = null);
  const ecdh = createECDH("prime256v1");
  for (let i = 0; i < 8; i++) {
    const d = Buffer.from(hkdfSync("sha256", Buffer.from(secret, "base64"), "koin-web-push", `vapid-p256-${i}`, 32));
    try {
      ecdh.setPrivateKey(d); // Throws in the (astronomically unlikely) case d is out of range; try the next.
      return (keys = { publicKey: ecdh.getPublicKey().toString("base64url"), privateKey: d.toString("base64url") });
    } catch {
      /* next */
    }
  }
  return (keys = null);
}

/** Only real browser push services: KOIN must never be made to send requests to arbitrary addresses. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
function allowedEndpoint(url: string) {
  try {
    const u = new URL(url);
    const extra = (process.env.PUSH_EXTRA_HOSTS ?? "").split(",").filter(Boolean);
    return u.protocol === "https:" && (PUSH_HOSTS.some((h) => h.test(u.hostname)) || extra.includes(u.hostname));
  } catch {
    return false;
  }
}

export const subscriptionInput = z.object({
  endpoint: z.string().max(1000).refine(allowedEndpoint, "That isn't a browser push address."),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
  label: z.string().trim().max(60).catch("This device"),
});

/** Turns push on for this browser. Re-subscribing the same browser just refreshes it (and moves it to whoever is signed in). */
export async function addPushDevice(ctx: OrgContext, raw: unknown) {
  const s = subscriptionInput.parse(raw);
  const values = { userId: ctx.userId, endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth, label: s.label || "This device" };
  await runAsSystem(async (tx) => {
    await tx.insert(pushSubscriptions).values(values).onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: values });
    // A person rarely has more than a handful of devices; keep the newest 10.
    const old = await tx.select({ id: pushSubscriptions.id }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, ctx.userId)).orderBy(desc(pushSubscriptions.createdAt)).offset(10);
    if (old.length) await tx.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, old.map((o) => o.id)));
  });
}

/** By endpoint (this browser) or id (from the device list). Only ever your own devices. */
export async function removePushDevice(ctx: OrgContext, by: { endpoint?: string; id?: string }) {
  if (!by.endpoint && !(by.id && z.uuid().safeParse(by.id).success)) return;
  await runAsSystem((tx) =>
    tx
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.userId, ctx.userId), by.endpoint ? eq(pushSubscriptions.endpoint, by.endpoint) : eq(pushSubscriptions.id, by.id!))),
  );
}

export async function listPushDevices(ctx: OrgContext) {
  return runAsSystem((tx) =>
    tx
      .select({ id: pushSubscriptions.id, label: pushSubscriptions.label, endpoint: pushSubscriptions.endpoint, createdAt: pushSubscriptions.createdAt, lastSentAt: pushSubscriptions.lastSentAt })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, ctx.userId))
      .orderBy(desc(pushSubscriptions.createdAt)),
  );
}

function subject() {
  const url = env().NEXT_PUBLIC_APP_URL;
  return url.startsWith("https://") ? url : "mailto:push@koin.invalid";
}

type Payload = { title: string; body: string; url: string; tag?: string };

/** Sends to every device of a user. Devices the push service says are gone are removed. Returns how many got it. */
export async function pushToUser(userId: string, payload: Payload, only?: { endpoint?: string }): Promise<{ sent: number; reason?: string }> {
  const k = vapidKeys();
  if (!k) return { sent: 0, reason: "Push isn't set up on the server (ENCRYPTION_KEY is missing)." };
  const subs = await runAsSystem((tx) =>
    tx
      .select()
      .from(pushSubscriptions)
      .where(and(eq(pushSubscriptions.userId, userId), only?.endpoint ? eq(pushSubscriptions.endpoint, only.endpoint) : undefined)),
  );
  if (!subs.length) return { sent: 0, reason: "No devices have push turned on." };
  let sent = 0;
  let reason: string | undefined;
  for (const s of subs) {
    if (!allowedEndpoint(s.endpoint)) continue;
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), {
        vapidDetails: { subject: subject(), publicKey: k.publicKey, privateKey: k.privateKey },
        TTL: 60 * 60 * 24,
        urgency: "high",
        timeout: 10_000,
      });
      sent++;
      await runAsSystem((tx) => tx.update(pushSubscriptions).set({ lastSentAt: new Date() }).where(eq(pushSubscriptions.id, s.id)));
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        // The browser unsubscribed, was reset or uninstalled: forget it.
        await runAsSystem((tx) => tx.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id)));
        reason = "That device no longer accepts notifications, so it was removed. Turn them on again there.";
      } else {
        reason = "The push service didn't accept the notification. Try again in a moment.";
      }
    }
  }
  return { sent, reason: sent ? undefined : reason };
}

/** A team notification, as it appears on a lock screen or in the notification centre. */
export async function deliverPush(orgId: string, p: { userId: string; type: string; title: string; href: string }) {
  const [org] = await runAsSystem((tx) => tx.select({ name: organizations.name, slug: organizations.slug }).from(organizations).where(eq(organizations.id, orgId)));
  if (!org) return { sent: 0, reason: "Church not found." };
  const href = p.href.startsWith("/") ? p.href : "";
  return pushToUser(p.userId, { title: outsideAlertLine(p.type, p.title), body: org.name, url: `/w/${org.slug}${href}`, tag: `${p.type}:${href}` });
}

export async function sendTestPush(ctx: OrgContext, endpoint?: string) {
  const r = await pushToUser(ctx.userId, { title: "Notifications are on", body: `You'll hear about work at ${ctx.org.name} here.`, url: `/w/${ctx.org.slug}/account#notifications`, tag: "test" }, endpoint ? { endpoint } : undefined);
  if (!r.sent) throw new ValidationError(r.reason ?? "Nothing was sent.");
  return r.sent;
}
