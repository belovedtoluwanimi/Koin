/** Integration boundary. Each channel provider implements this interface. */
export type DeliveryResult =
  | { ok: true; providerMessageId?: string; status: "sent" | "delivered" }
  | { ok: false; status: "failed" | "not_sent"; reason: string };

export interface MessageProvider {
  readonly channel: "whatsapp" | "email" | "sms";
  send(input: { to: string; body: string; subject?: string | null }): Promise<DeliveryResult>;
}

export type WhatsAppConfig = { accessToken: string; phoneNumberId: string; businessAccountId?: string };
