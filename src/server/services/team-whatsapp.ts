import "server-only";
import { and, eq } from "drizzle-orm";
import { WHATSAPP_NOTIFICATION_TYPES } from "@/lib/constants";
import { toWhatsAppNumber } from "@/lib/phone";
import type { OrgContext } from "@/server/authz/context";
import { runAsSystem, runInTenant } from "@/server/db";
import { integrations, organizations, users } from "@/server/db/schema";
import { appUrl } from "@/server/email";
import { ValidationError } from "@/server/errors";
import { resolveProvider } from "@/server/integrations";

/**
 * WhatsApp alerts for the team (not members): assignments, overdue follow-ups
 * and escalations, sent from the church's own WhatsApp Business number to the
 * team member's own number. Free text when they've messaged the church in the
 * last 24 hours; otherwise the church's approved template carries it.
 */

export const canWhatsApp = (type: string) => (WHATSAPP_NOTIFICATION_TYPES as readonly string[]).includes(type);

/** The text sent. Care stays private: no names or details leave KOIN on WhatsApp. */
export function teamWhatsAppText(n: { type: string; title: string; churchName: string; url: string }) {
  const line = n.type === "care.escalated" ? "A care case was escalated to you." : n.type === "care.assigned" ? "A care case was assigned to you." : n.title;
  return `${n.churchName} · KOIN\n${line}\n\nOpen: ${n.url}`;
}

/** Called by the job worker. Returns why nothing went, for the job log. Never retries a send that may have arrived. */
export async function deliverTeamWhatsApp(orgId: string, p: { userId: string; type: string; title: string; href: string }): Promise<string | null> {
  if (!canWhatsApp(p.type)) return "Not a WhatsApp alert type.";
  const [u] = await runAsSystem((tx) => tx.select({ phone: users.phone }).from(users).where(eq(users.id, p.userId)));
  if (!u?.phone) return "No WhatsApp number on their account.";
  const ready = await runInTenant(orgId, null, async (tx) => {
    const [org] = await tx.select({ name: organizations.name, slug: organizations.slug, country: organizations.country, timezone: organizations.timezone }).from(organizations).where(eq(organizations.id, orgId));
    const r = await resolveProvider(tx, orgId, "whatsapp");
    return org && r.provider ? { org, provider: r.provider } : null;
  });
  if (!ready) return "WhatsApp isn't connected.";
  const to = toWhatsAppNumber(u.phone, ready.org.country, ready.org.timezone);
  if (!to) return "Their WhatsApp number isn't complete.";
  const href = p.href.startsWith("/") ? p.href : "";
  const body = teamWhatsAppText({ type: p.type, title: p.title, churchName: ready.org.name, url: appUrl(`/w/${ready.org.slug}${href}`) });
  const r = await ready.provider.send({ to, body });
  return r.ok ? null : r.reason;
}

/** Whether this church can send team alerts, and the signed-in person's number. */
export async function teamWhatsAppStatus(ctx: OrgContext) {
  const [connected, me] = await Promise.all([
    ctx.run(async (tx) => {
      const [row] = await tx
        .select({ status: integrations.status })
        .from(integrations)
        .where(and(eq(integrations.organizationId, ctx.orgId), eq(integrations.provider, "whatsapp")));
      return row?.status === "connected";
    }),
    runAsSystem((tx) => tx.select({ phone: users.phone }).from(users).where(eq(users.id, ctx.userId))),
  ]);
  return { connected, phone: me[0]?.phone ?? null };
}

/** Saves (or clears) the signed-in person's WhatsApp number, stored as +international digits. */
export async function saveMyWhatsAppNumber(ctx: OrgContext, raw: string) {
  const s = raw.trim();
  let phone: string | null = null;
  if (s) {
    const n = toWhatsAppNumber(s, ctx.org.country, ctx.org.timezone);
    if (!n) throw new ValidationError("Enter a full WhatsApp number, e.g. +234 803 123 4567.", { phone: ["Enter a full number"] });
    phone = `+${n}`;
  }
  await runAsSystem((tx) => tx.update(users).set({ phone }).where(eq(users.id, ctx.userId)));
  return phone;
}

/** Sends the signed-in person a real alert, exactly as their notifications will arrive. */
export async function sendMyWhatsAppTest(ctx: OrgContext) {
  const why = await deliverTeamWhatsApp(ctx.orgId, { userId: ctx.userId, type: "followup.assigned", title: "This is a test alert. Your WhatsApp notifications are working.", href: "/account#notifications" });
  if (why) throw new ValidationError(why === "No WhatsApp number on their account." ? "Save your WhatsApp number first." : why);
}
