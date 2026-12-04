import "server-only";
import type { DeliveryResult, MessageProvider, WhatsAppConfig } from "./types";

/** Overridable only so tests can point at a local mock of the Graph API. */
const graph = () => process.env.WHATSAPP_API_BASE || "https://graph.facebook.com/v21.0";

type GraphError = { code?: number; message?: string; error_data?: { details?: string } };
type GraphResponse = { messages?: { id: string }[]; error?: GraphError };

/** Meta error codes that mean "outside the 24-hour customer-service window". */
const OUTSIDE_WINDOW = new Set([131047, 470]);

/** Plain-language reasons for the errors churches actually hit. */
export function explainWhatsAppError(e: GraphError | undefined, status: number): string {
  switch (e?.code) {
    case 131047:
    case 470:
      return "More than 24 hours since this person last messaged you, so WhatsApp only allows an approved template. Add one in Integrations, or use “Open in WhatsApp”.";
    case 131030:
      return "This number isn't on your WhatsApp test number's allowed list. Add it in Meta → WhatsApp → API setup, or use your live business number.";
    case 131026:
      return "WhatsApp couldn't deliver to this number (it may not be on WhatsApp).";
    case 131056:
      return "Too many messages to this person too quickly. Try again in a few minutes.";
    case 132000:
    case 132001:
      return "The approved template name or language doesn't match what's in WhatsApp Manager.";
    case 190:
      return "Your WhatsApp access token has expired. Reconnect WhatsApp in Integrations with a permanent token.";
    case 10:
    case 200:
      return "The access token doesn't have permission to send from this number.";
    case 100:
      return e.error_data?.details ?? e.message ?? "WhatsApp rejected the request.";
    default:
      return (e?.error_data?.details ?? e?.message ?? `WhatsApp API error ${status}`).slice(0, 200);
  }
}

/**
 * WhatsApp Cloud API (Meta) provider. Credentials are decrypted server-side
 * per church and never sent to the browser.
 *
 * Meta only allows free-form text inside the 24-hour customer-service window
 * (24h after the person last messaged the church). Outside it, if the church
 * has an approved template with one body variable, the message is re-sent
 * through that template automatically.
 */
export class WhatsAppCloudProvider implements MessageProvider {
  readonly channel = "whatsapp" as const;
  constructor(private readonly config: WhatsAppConfig) {}

  private async post(payload: Record<string, unknown>): Promise<{ ok: boolean; status: number; json: GraphResponse }> {
    const res = await fetch(`${graph()}/${encodeURIComponent(this.config.phoneNumberId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.config.accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", ...payload }),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => ({}))) as GraphResponse;
    return { ok: res.ok, status: res.status, json };
  }

  /** `to` must already be international digits (see toWhatsAppNumber). */
  async send({ to, body, imageUrl }: { to: string; body: string; imageUrl?: string | null }): Promise<DeliveryResult> {
    const recipient = to.replace(/\D/g, "");
    try {
      // A picture with a caption (captions are limited to 1024 characters); otherwise plain text.
      const r =
        imageUrl && body.length <= 1024
          ? await this.post({ to: recipient, type: "image", image: { link: imageUrl, caption: body } })
          : await this.post({ to: recipient, type: "text", text: { body, preview_url: true } });
      if (r.ok) return { ok: true, status: "sent", providerMessageId: r.json.messages?.[0]?.id };
      if (OUTSIDE_WINDOW.has(r.json.error?.code ?? 0) && this.config.templateName) {
        return this.sendTemplate(recipient, this.config.templateName, this.config.templateLanguage ?? "en", [body]);
      }
      return { ok: false, status: "failed", reason: explainWhatsAppError(r.json.error, r.status) };
    } catch {
      return { ok: false, status: "failed", reason: "Could not reach WhatsApp. Tap retry in a moment." };
    }
  }

  /** Sends an approved template. `params` fill {{1}}, {{2}}… in the template body. */
  async sendTemplate(to: string, name: string, language: string, params: string[] = []): Promise<DeliveryResult> {
    try {
      const r = await this.post({
        to: to.replace(/\D/g, ""),
        type: "template",
        template: {
          name,
          language: { code: language },
          ...(params.length ? { components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text: text.replace(/\s*\n+\s*/g, " ").slice(0, 1000) })) }] } : {}),
        },
      });
      if (r.ok) return { ok: true, status: "sent", providerMessageId: r.json.messages?.[0]?.id };
      return { ok: false, status: "failed", reason: explainWhatsAppError(r.json.error, r.status) };
    } catch {
      return { ok: false, status: "failed", reason: "Could not reach WhatsApp. Tap retry in a moment." };
    }
  }

  /** Lightweight credential check used when connecting the integration. */
  static async verify(config: WhatsAppConfig): Promise<{ ok: boolean; displayPhone?: string; verifiedName?: string; reason?: string }> {
    try {
      const res = await fetch(`${graph()}/${encodeURIComponent(config.phoneNumberId)}?fields=display_phone_number,verified_name`, {
        headers: { Authorization: `Bearer ${config.accessToken}` },
        signal: AbortSignal.timeout(10_000),
      });
      const json = (await res.json().catch(() => ({}))) as { display_phone_number?: string; verified_name?: string; error?: GraphError };
      if (!res.ok) return { ok: false, reason: explainWhatsAppError(json.error, res.status) };
      return { ok: true, displayPhone: json.display_phone_number, verifiedName: json.verified_name };
    } catch {
      return { ok: false, reason: "Could not reach WhatsApp to verify these credentials." };
    }
  }
}
