import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";

/** Overridable only so tests can point at a local mock of the Paystack API. */
const api = () => process.env.PAYSTACK_API_BASE || "https://api.paystack.co";

export type PaystackAuthorization = {
  authorization_code: string;
  reusable: boolean;
  last4: string;
  exp_month: string;
  exp_year: string;
  card_type?: string;
  brand?: string;
  bank?: string | null;
  channel?: string;
};

/** The part of a Paystack transaction KOIN relies on (from verify, charge_authorization and the charge.success webhook). */
export type PaystackTransaction = {
  reference: string;
  status: "success" | "failed" | "abandoned" | "ongoing" | "pending" | "processing" | "queued" | "reversed" | string;
  amount: number;
  currency: string;
  channel?: string;
  gateway_response?: string;
  paid_at?: string | null;
  authorization?: PaystackAuthorization | null;
  customer?: { email?: string; customer_code?: string } | null;
  metadata?: Record<string, unknown> | string | null;
};

export const paystackConfigured = () => !!env().PAYSTACK_SECRET_KEY;

/** "live", "test" or "off", from the key's prefix (never the key itself). */
export function paystackMode(): "live" | "test" | "off" {
  const key = env().PAYSTACK_SECRET_KEY;
  return !key ? "off" : key.startsWith("sk_live_") ? "live" : "test";
}

function secret() {
  const key = env().PAYSTACK_SECRET_KEY;
  if (!key) throw new AppError("Online payments aren't set up yet (PAYSTACK_SECRET_KEY).", 503, "config");
  return key;
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown, key: string = secret()): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${api()}${path}`, {
      method,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new AppError("We couldn't reach Paystack. Please try again in a moment.", 502, "paystack");
  }
  const json = (await res.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: T };
  if (!res.ok || !json.status || !json.data) {
    throw new AppError(json.message ? `Paystack: ${json.message}` : `Paystack returned an error (${res.status}).`, 502, "paystack");
  }
  return json.data;
}

/**
 * Starts a transaction. KOIN opens it in Paystack's pop-up with `access_code`; if the pop-up can't load,
 * the church is sent to `authorization_url` and comes back to `callbackUrl?reference=…`.
 */
export function initializeTransaction(
  input: {
    email: string;
    amountMinor: number;
    currency: string;
    reference: string;
    callbackUrl: string;
    metadata: Record<string, unknown>;
  },
  key?: string,
) {
  return call<{ authorization_url: string; reference: string; access_code?: string }>("POST", "/transaction/initialize", {
    email: input.email,
    amount: input.amountMinor,
    currency: input.currency,
    reference: input.reference,
    callback_url: input.callbackUrl,
    metadata: input.metadata,
  }, key);
}

export function verifyTransaction(reference: string, key?: string) {
  return call<PaystackTransaction>("GET", `/transaction/verify/${encodeURIComponent(reference)}`, undefined, key);
}

/** Charges a saved card (automatic renewal). */
export function chargeAuthorization(input: { email: string; amountMinor: number; currency: string; authorizationCode: string; reference: string; metadata: Record<string, unknown> }) {
  return call<PaystackTransaction>("POST", "/transaction/charge_authorization", {
    email: input.email,
    amount: input.amountMinor,
    currency: input.currency,
    authorization_code: input.authorizationCode,
    reference: input.reference,
    metadata: input.metadata,
  });
}

/** Webhooks are signed with HMAC-SHA512 of the raw body using the secret key. */
export function validWebhookSignature(rawBody: string, signature: string | null, key = env().PAYSTACK_SECRET_KEY): boolean {
  if (!key || !signature) return false;
  const expected = Buffer.from(createHmac("sha512", key).update(rawBody).digest("hex"));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Checks a church's own secret key: Paystack answers the balance call only for a valid key. */
export async function checkSecretKey(key: string): Promise<{ ok: true; balance?: string } | { ok: false; reason: string }> {
  try {
    const rows = await call<{ currency: string; balance: number }[]>("GET", "/balance", undefined, key);
    const b = rows[0];
    return { ok: true, balance: b ? `${b.currency} ${(b.balance / 100).toLocaleString("en-NG")}` : undefined };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    return { ok: false, reason: /invalid key|unauthori/i.test(msg) ? "Paystack didn't accept that secret key. Copy it again from Settings → API Keys & Webhooks." : msg || "Paystack didn't accept that secret key." };
  }
}
