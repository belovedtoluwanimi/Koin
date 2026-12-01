import "server-only";
import { env } from "@/server/env";

export type EmailMessage = { to: string; subject: string; text: string; html?: string };
export type EmailResult = { delivered: boolean; providerId?: string; reason?: string };

export function emailConfigured(): boolean {
  return !!env().RESEND_API_KEY;
}

/**
 * Sends transactional email through Resend when RESEND_API_KEY is set.
 * Without it nothing is sent; in development the message is printed to the
 * server log so verification/reset links can still be followed locally.
 */
export async function sendEmail(msg: EmailMessage): Promise<EmailResult> {
  const { RESEND_API_KEY, EMAIL_FROM, NODE_ENV } = env();
  if (!RESEND_API_KEY) {
    if (NODE_ENV === "development") {
      console.info(`\n[koin:email:dev] To: ${msg.to}\nSubject: ${msg.subject}\n${msg.text}\n`);
    }
    return { delivered: false, reason: "Email provider not configured" };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: EMAIL_FROM, to: msg.to, subject: msg.subject, text: msg.text, html: msg.html }),
    });
    if (!res.ok) return { delivered: false, reason: `Email provider responded ${res.status}` };
    const json = (await res.json()) as { id?: string };
    return { delivered: true, providerId: json.id };
  } catch {
    return { delivered: false, reason: "Email provider unreachable" };
  }
}

export function appUrl(path: string): string {
  return new URL(path, env().NEXT_PUBLIC_APP_URL).toString();
}
