import "server-only";
import type { DeliveryResult, MessageProvider, WhatsAppConfig } from "./types";

const GRAPH = "https://graph.facebook.com/v21.0";

/**
 * WhatsApp Cloud API (Meta) provider. Credentials are decrypted server-side
 * per church and never sent to the browser.
 * Note: Meta only allows free-form text inside the 24h customer-service
 * window; outside it, approved templates are required and Meta will reject
 * the send — that rejection is recorded on the message as `failed`.
 */
export class WhatsAppCloudProvider implements MessageProvider {
  readonly channel = "whatsapp" as const;
  constructor(private readonly config: WhatsAppConfig) {}

  async send({ to, body }: { to: string; body: string }): Promise<DeliveryResult> {
    const recipient = to.replace(/[^0-9]/g, "");
    try {
      const res = await fetch(`${GRAPH}/${encodeURIComponent(this.config.phoneNumberId)}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${this.config.accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", to: recipient, type: "text", text: { body, preview_url: false } }),
        signal: AbortSignal.timeout(10_000),
      });
      const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
      if (!res.ok) return { ok: false, status: "failed", reason: json.error?.message?.slice(0, 200) ?? `WhatsApp API error ${res.status}` };
      return { ok: true, status: "sent", providerMessageId: json.messages?.[0]?.id };
    } catch {
      return { ok: false, status: "failed", reason: "Could not reach WhatsApp. We'll show this as failed so you can retry." };
    }
  }

  /** Lightweight credential check used when connecting the integration. */
  static async verify(config: WhatsAppConfig): Promise<{ ok: boolean; displayPhone?: string; reason?: string }> {
    try {
      const res = await fetch(`${GRAPH}/${encodeURIComponent(config.phoneNumberId)}?fields=display_phone_number,verified_name`, {
        headers: { Authorization: `Bearer ${config.accessToken}` },
        signal: AbortSignal.timeout(10_000),
      });
      const json = (await res.json().catch(() => ({}))) as { display_phone_number?: string; error?: { message?: string } };
      if (!res.ok) return { ok: false, reason: json.error?.message ?? "WhatsApp rejected these credentials." };
      return { ok: true, displayPhone: json.display_phone_number };
    } catch {
      return { ok: false, reason: "Could not reach WhatsApp to verify these credentials." };
    }
  }
}
