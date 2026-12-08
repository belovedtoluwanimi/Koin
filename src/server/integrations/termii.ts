import "server-only";
import type { DeliveryResult, MessageProvider } from "./types";

/** Overridable only so tests can point at a local mock of Termii. */
const base = () => process.env.TERMII_API_BASE || "https://api.ng.termii.com";

export type TermiiConfig = {
  apiKey: string;
  /** The approved sender ID (up to 11 letters or numbers), e.g. "GraceCity". */
  senderId: string;
  /** "generic" (cheaper, doesn't reach numbers on Do-Not-Disturb) or "dnd" (reaches them; needs activating with Termii). */
  route: "generic" | "dnd";
};

type TermiiResponse = { message_id?: string; message?: string; balance?: number | string; user?: string; currency?: string; code?: string };

/** Plain-language reasons for the errors churches actually hit. */
export function explainTermiiError(status: number, message: string | undefined): string {
  const m = (message ?? "").toLowerCase();
  if (status === 401 || m.includes("api key") || m.includes("unauthori")) return "Termii didn't accept the API key. Check it in your Termii dashboard and reconnect SMS.";
  if (m.includes("insufficient") || m.includes("balance")) return "Your Termii balance is too low to send this. Top up in your Termii dashboard.";
  if (m.includes("sender")) return "Termii hasn't approved this sender ID yet. Request it in your Termii dashboard, or use one that's approved.";
  if (m.includes("dnd")) return "This number is on Do-Not-Disturb. Turn on the DND route in Integrations → SMS (it needs activating with Termii).";
  return (message || `Termii error ${status}`).slice(0, 200);
}

/** Termii SMS provider. The API key is decrypted server-side per church and never sent to the browser. */
export class TermiiProvider implements MessageProvider {
  readonly channel = "sms" as const;
  constructor(private readonly config: TermiiConfig) {}

  /** `to` must already be international digits (see toWhatsAppNumber: the same format works for SMS). */
  async send({ to, body }: { to: string; body: string }): Promise<DeliveryResult> {
    try {
      const res = await fetch(`${base()}/api/sms/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: this.config.apiKey, to: to.replace(/\D/g, ""), from: this.config.senderId, sms: body, type: "plain", channel: this.config.route }),
        signal: AbortSignal.timeout(10_000),
      });
      const json = (await res.json().catch(() => ({}))) as TermiiResponse;
      if (res.ok && json.message_id) return { ok: true, status: "sent", providerMessageId: json.message_id };
      return { ok: false, status: "failed", reason: explainTermiiError(res.status, json.message) };
    } catch {
      return { ok: false, status: "failed", reason: "Could not reach Termii. Tap retry in a moment." };
    }
  }

  /** Checks the API key by reading the account balance. */
  static async verify(config: Pick<TermiiConfig, "apiKey">): Promise<{ ok: boolean; reason?: string; balance?: string }> {
    try {
      const res = await fetch(`${base()}/api/get-balance?api_key=${encodeURIComponent(config.apiKey)}`, { signal: AbortSignal.timeout(10_000) });
      const json = (await res.json().catch(() => ({}))) as TermiiResponse;
      if (!res.ok || json.balance === undefined) return { ok: false, reason: explainTermiiError(res.status, json.message) };
      return { ok: true, balance: `${json.currency ?? "NGN"} ${Number(json.balance).toLocaleString("en", { maximumFractionDigits: 2 })}` };
    } catch {
      return { ok: false, reason: "Could not reach Termii. Check your connection and try again." };
    }
  }
}

/** One SMS page is 160 characters (70 if it has emoji or other non-GSM characters); longer messages are joined pages of 153 (or 67). */
export function smsPages(body: string) {
  const unicode = /[^\n\r\x20-\x7E£¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ¤¡ÄÖÑÜ§¿äöñüà€^{}\\[~\]|]/.test(body);
  const [single, multi] = unicode ? [70, 67] : [160, 153];
  return body.length <= single ? 1 : Math.ceil(body.length / multi);
}
