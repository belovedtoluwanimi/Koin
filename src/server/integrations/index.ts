import "server-only";
import { and, eq } from "drizzle-orm";
import type { Tx } from "@/server/db";
import { integrations } from "@/server/db/schema";
import { emailConfigured, sendEmail } from "@/server/email";
import { decryptJson } from "@/server/encryption";
import type { MessageProvider, WhatsAppConfig } from "./types";
import { TermiiProvider, type TermiiConfig } from "./termii";
import { WhatsAppCloudProvider } from "./whatsapp";

class EmailProvider implements MessageProvider {
  readonly channel = "email" as const;
  async send({ to, body, subject }: { to: string; body: string; subject?: string | null }) {
    const r = await sendEmail({ to, subject: subject || "A message from your church", text: body });
    return r.delivered
      ? ({ ok: true, status: "sent", providerMessageId: r.providerId } as const)
      : ({ ok: false, status: "not_sent", reason: r.reason ?? "Email not sent" } as const);
  }
}

export type ProviderResolution = { provider: MessageProvider } | { provider: null; reason: string };

/** Resolves the live provider for a channel, or explains why none is connected. Never fakes a send. */
export async function resolveProvider(tx: Tx, orgId: string, channel: "whatsapp" | "email" | "sms"): Promise<ProviderResolution> {
  if (channel === "email") {
    return emailConfigured() ? { provider: new EmailProvider() } : { provider: null, reason: "Email isn't configured for KOIN yet." };
  }
  const [row] = await tx
    .select()
    .from(integrations)
    .where(and(eq(integrations.organizationId, orgId), eq(integrations.provider, channel)))
    .limit(1);
  if (!row || row.status !== "connected" || !row.encryptedConfig) {
    return {
      provider: null,
      reason:
        channel === "whatsapp" ? "WhatsApp isn't connected. Connect it in Administration → Integrations." : "SMS isn't connected. Connect Termii in Administration → Integrations.",
    };
  }
  if (channel === "whatsapp") {
    try {
      return { provider: new WhatsAppCloudProvider(decryptJson<WhatsAppConfig>(row.encryptedConfig)) };
    } catch {
      return { provider: null, reason: "WhatsApp credentials could not be read. Reconnect the integration." };
    }
  }
  try {
    return { provider: new TermiiProvider(decryptJson<TermiiConfig>(row.encryptedConfig)) };
  } catch {
    return { provider: null, reason: "SMS credentials could not be read. Reconnect SMS in Integrations." };
  }
}
