/** Integration boundary. Each channel provider implements this interface. */
export type DeliveryResult =
  | { ok: true; providerMessageId?: string; status: "sent" | "delivered" }
  | { ok: false; status: "failed" | "not_sent"; reason: string };

export interface MessageProvider {
  readonly channel: "whatsapp" | "email" | "sms";
  /** imageUrl: a public image sent with the message (WhatsApp sends it as a picture with the body as caption). */
  send(input: { to: string; body: string; subject?: string | null; imageUrl?: string | null }): Promise<DeliveryResult>;
}

export type WhatsAppConfig = {
  accessToken: string;
  phoneNumberId: string;
  businessAccountId?: string;
  /** Approved template with one body variable ({{1}}), used outside the 24-hour window. */
  templateName?: string;
  templateLanguage?: string;
};
