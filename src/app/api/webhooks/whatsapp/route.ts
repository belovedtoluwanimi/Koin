import { createHmac, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { runAsSystem } from "@/server/db";
import { messages } from "@/server/db/schema";
import { env } from "@/server/env";
import { explainWhatsAppError } from "@/server/integrations/whatsapp";
import { receiveWhatsApp } from "@/server/services/messaging";

/** Meta webhook verification handshake (Callback URL + Verify token in the Meta app). */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const token = env().WHATSAPP_WEBHOOK_VERIFY_TOKEN;
  if (token && u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === token) {
    return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

/** Checks Meta's X-Hub-Signature-256 (HMAC-SHA256 of the raw body with the app secret). */
function validSignature(raw: string, header: string | null, secret: string): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(raw).digest("hex"));
  const got = Buffer.from(header.slice(7));
  return got.length === expected.length && timingSafeEqual(got, expected);
}

const ORDER = ["queued", "sent", "delivered", "read"] as const;

type Status = { id: string; status: string; errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[] };
type Inbound = {
  id: string;
  from: string;
  type: string;
  text?: { body?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  image?: { caption?: string };
  video?: { caption?: string };
  document?: { caption?: string; filename?: string };
  location?: { name?: string; address?: string };
};
type Change = {
  value?: {
    metadata?: { phone_number_id?: string };
    contacts?: { wa_id?: string; profile?: { name?: string } }[];
    statuses?: Status[];
    messages?: Inbound[];
  };
};

function inboundText(m: Inbound): string {
  switch (m.type) {
    case "text":
      return m.text?.body ?? "";
    case "button":
      return m.button?.text ?? "";
    case "interactive":
      return m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? "";
    case "image":
      return m.image?.caption ? `📷 ${m.image.caption}` : "📷 Sent a photo";
    case "video":
      return m.video?.caption ? `🎥 ${m.video.caption}` : "🎥 Sent a video";
    case "audio":
      return "🎤 Sent a voice note";
    case "document":
      return `📄 ${m.document?.caption ?? m.document?.filename ?? "Sent a document"}`;
    case "location":
      return `📍 ${[m.location?.name, m.location?.address].filter(Boolean).join(", ") || "Shared a location"}`;
    case "sticker":
      return "Sent a sticker";
    default:
      return "Sent a message (open WhatsApp to view it)";
  }
}

/**
 * Delivery status callbacks and incoming messages. Status updates only touch
 * messages KOIN sent (matched by provider message id) and only move forward
 * (or to failed). Incoming messages are routed to the church whose WhatsApp
 * number received them.
 */
export async function POST(req: Request) {
  const { WHATSAPP_WEBHOOK_VERIFY_TOKEN: verifyToken, WHATSAPP_APP_SECRET: appSecret, NODE_ENV } = env();
  if (!verifyToken) return NextResponse.json({ error: "not_configured" }, { status: 404 });
  // In production every call must be signed by Meta. Without the app secret KOIN can't check, so it refuses
  // rather than trusting anyone who finds the URL. (Local development and tests may run unsigned.)
  if (!appSecret && NODE_ENV === "production") {
    console.error("[koin:whatsapp] Webhook refused: set WHATSAPP_APP_SECRET (Meta app → App settings → Basic → App secret).");
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }
  const raw = await req.text();
  if (appSecret && !validSignature(raw, req.headers.get("x-hub-signature-256"), appSecret)) {
    return NextResponse.json({ error: "bad_signature" }, { status: 401 });
  }
  let body: { entry?: { changes?: Change[] }[] } | null = null;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  const changes = body?.entry?.flatMap((e) => e.changes ?? []) ?? [];

  for (const s of changes.flatMap((c) => c.value?.statuses ?? []).slice(0, 100)) {
    if (!["sent", "delivered", "read", "failed"].includes(s.status) || typeof s.id !== "string") continue;
    await runAsSystem(async (tx) => {
      const [m] = await tx.select({ id: messages.id, status: messages.status }).from(messages).where(eq(messages.providerMessageId, s.id)).limit(1);
      if (!m) return;
      const forward = s.status === "failed" || ORDER.indexOf(s.status as (typeof ORDER)[number]) > ORDER.indexOf(m.status as (typeof ORDER)[number]);
      if (!forward) return;
      const reason = s.status === "failed" ? explainWhatsAppError(s.errors?.[0], 400) : null;
      await tx.update(messages).set({ status: s.status as "sent", statusReason: reason }).where(eq(messages.id, m.id));
    });
  }

  for (const c of changes) {
    const phoneNumberId = c.value?.metadata?.phone_number_id;
    if (!phoneNumberId) continue;
    for (const m of (c.value?.messages ?? []).slice(0, 50)) {
      if (typeof m.id !== "string" || typeof m.from !== "string") continue;
      const profileName = c.value?.contacts?.find((x) => x.wa_id === m.from)?.profile?.name;
      await receiveWhatsApp({ phoneNumberId, from: m.from, body: inboundText(m), providerMessageId: m.id, profileName });
    }
  }
  // Always 200 quickly so Meta doesn't retry or disable the webhook.
  return NextResponse.json({ ok: true });
}
