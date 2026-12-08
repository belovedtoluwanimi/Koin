import { NextResponse } from "next/server";
import { handleGivingWebhook } from "@/server/services/online-giving";

export const dynamic = "force-dynamic";

/**
 * Paystack webhooks for a church's OWN Paystack account (the church pastes this URL into its Paystack
 * settings). Signed with that church's secret key; recording a gift is idempotent, so retries are harmless.
 */
export async function POST(req: Request, { params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const raw = await req.text();
  const result = await handleGivingWebhook(org, raw, req.headers.get("x-paystack-signature"));
  if (!result) return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  return NextResponse.json({ ok: true, ...result });
}
