import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { runAsSystem } from "@/server/db";
import { messages } from "@/server/db/schema";
import { env } from "@/server/env";

/** Meta webhook verification handshake. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const token = env().WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  if (token && u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === token) {
    return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

const ORDER = ["queued", "sent", "delivered", "read"] as const;

/**
 * Delivery status callbacks. Only updates messages KOIN itself sent, matched
 * by the provider message id, and only moves status forward (or to failed).
 */
export async function POST(req: Request) {
  if (!env().WHATSAPP_WEBHOOK_VERIFY_TOKEN) return NextResponse.json({ error: "not_configured" }, { status: 404 });
  const body = (await req.json().catch(() => null)) as {
    entry?: { changes?: { value?: { statuses?: { id: string; status: string }[] } }[] }[];
  } | null;
  const statuses = body?.entry?.flatMap((e) => e.changes ?? []).flatMap((c) => c.value?.statuses ?? []) ?? [];
  for (const s of statuses.slice(0, 100)) {
    if (!["sent", "delivered", "read", "failed"].includes(s.status) || typeof s.id !== "string") continue;
    await runAsSystem(async (tx) => {
      const [m] = await tx.select({ id: messages.id, status: messages.status }).from(messages).where(eq(messages.providerMessageId, s.id)).limit(1);
      if (!m) return;
      const forward = s.status === "failed" || ORDER.indexOf(s.status as (typeof ORDER)[number]) > ORDER.indexOf(m.status as (typeof ORDER)[number]);
      if (forward) await tx.update(messages).set({ status: s.status as "sent" }).where(eq(messages.id, m.id));
    });
  }
  return NextResponse.json({ ok: true });
}
