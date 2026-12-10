import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "@/server/env";

export type EmailMessage = { to: string; subject: string; text: string; html?: string; replyTo?: string };
export type EmailResult = { delivered: boolean; providerId?: string; reason?: string };
export type EmailProviderName = "smtp" | "resend" | "none";

type SmtpConfig = { host: string; port: number; user: string; pass: string };

/** SMTP settings from SMTP_* or the GMAIL_* shortcut (Gmail needs an App Password, not the normal password). */
function smtpConfig(): SmtpConfig | null {
  const e = env();
  if (e.GMAIL_USER && e.GMAIL_APP_PASSWORD) {
    return { host: "smtp.gmail.com", port: 465, user: e.GMAIL_USER, pass: e.GMAIL_APP_PASSWORD.replace(/\s+/g, "") };
  }
  if (e.SMTP_HOST && e.SMTP_USER && e.SMTP_PASSWORD) {
    return { host: e.SMTP_HOST, port: e.SMTP_PORT ?? 465, user: e.SMTP_USER, pass: e.SMTP_PASSWORD };
  }
  return null;
}

export function emailProvider(): EmailProviderName {
  if (smtpConfig()) return "smtp";
  if (env().RESEND_API_KEY) return "resend";
  return "none";
}

export function emailConfigured(): boolean {
  return emailProvider() !== "none";
}

function fromAddress(): string {
  const e = env();
  const smtp = smtpConfig();
  if (smtp) {
    // Gmail (and most SMTP servers) only deliver mail sent *from* the signed-in
    // account, so keep that address and only take the display name from EMAIL_FROM.
    const name = e.EMAIL_FROM?.match(/^\s*"?([^"<]+?)"?\s*</)?.[1] ?? "KOIN";
    return `${name} <${smtp.user}>`;
  }
  return e.EMAIL_FROM ?? "KOIN <no-reply@koin.app>";
}

const g = globalThis as unknown as { koinMailer?: Transporter };
function transporter(cfg: SmtpConfig): Transporter {
  g.koinMailer ??= nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465, // 465 = TLS from the start; 587 = STARTTLS
    auth: { user: cfg.user, pass: cfg.pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return g.koinMailer;
}

/**
 * Sends a transactional email. Always awaited by callers: on serverless
 * platforms work left running after the response is sent may never finish.
 * Failures are logged and returned, never thrown, so a mail problem can't
 * break sign-up or sign-in.
 */
export async function sendEmail(msg: EmailMessage): Promise<EmailResult> {
  const provider = emailProvider();
  if (provider === "none") {
    if (env().NODE_ENV === "development") {
      console.info(`\n[koin:email:dev] To: ${msg.to}\nSubject: ${msg.subject}\n${msg.text}\n`);
    }
    return { delivered: false, reason: "Email provider not configured" };
  }
  if (provider === "smtp") {
    try {
      const info = await transporter(smtpConfig()!).sendMail({ from: fromAddress(), to: msg.to, replyTo: msg.replyTo, subject: msg.subject, text: msg.text, html: msg.html ?? textToHtml(msg.text) });
      return { delivered: true, providerId: info.messageId };
    } catch (e) {
      console.error("[koin:email] SMTP send failed:", e instanceof Error ? e.message : e);
      return { delivered: false, reason: "Email could not be sent" };
    }
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env().RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: fromAddress(), to: msg.to, reply_to: msg.replyTo, subject: msg.subject, text: msg.text, html: msg.html ?? textToHtml(msg.text) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error("[koin:email] Resend responded", res.status);
      return { delivered: false, reason: `Email provider responded ${res.status}` };
    }
    const json = (await res.json()) as { id?: string };
    return { delivered: true, providerId: json.id };
  } catch {
    return { delivered: false, reason: "Email provider unreachable" };
  }
}

/** A simple, readable HTML version with clickable links. */
export function textToHtml(text: string): string {
  // Quotes are escaped too, and links stop at them, so nothing in the text can add attributes to a link.
  const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const linked = esc.replace(/(https?:\/\/[^\s&]+(?:&amp;[^\s&]+)*)/g, '<a href="$1" style="color:#0e5a46;font-weight:600">$1</a>');
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#0f1412;max-width:560px">${linked.replace(/\n/g, "<br>")}<p style="color:#7d7767;font-size:12px;margin-top:24px">KOIN · Church connection, made intentional</p></div>`;
}

export function appUrl(path: string): string {
  return new URL(path, env().NEXT_PUBLIC_APP_URL).toString();
}
