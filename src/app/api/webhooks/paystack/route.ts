import { NextResponse } from "next/server";
import { validWebhookSignature } from "@/server/integrations/paystack";
import { handlePaystackEvent } from "@/server/services/billing";

export const dynamic = "force-dynamic";

/**
 * Paystack webhooks (Settings → API Keys & Webhooks → Webhook URL).
 * Every call must carry a valid x-paystack-signature. Applying a payment is
 * idempotent, so Paystack's retries are harmless.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!validWebhookSignature(raw, req.headers.get("x-paystack-signature"))) {
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }
  let event: Parameters<typeof handlePaystackEvent>[0];
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "bad json" }, { status: 400 });
  }
  const result = await handlePaystackEvent(event);
  return NextResponse.json({ ok: true, ...result });
}
