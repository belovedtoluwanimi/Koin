import "server-only";
import { sendEmail } from "@/server/email";
import { env } from "@/server/env";

/** Addresses in PLATFORM_ADMIN_EMAILS (comma-separated). */
export function platformAdminEmails(): string[] {
  return (env().PLATFORM_ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Tells the people who run KOIN that something in the background went wrong
 * (e.g. renewals or church deletion failed in the daily run). Emails every
 * address in PLATFORM_ADMIN_EMAILS; never throws. Contains error messages
 * only — no church or member data.
 */
export async function alertPlatformAdmins(subject: string, problems: string[]): Promise<number> {
  let to: string[] = [];
  try {
    to = platformAdminEmails();
  } catch {
    return 0;
  }
  if (!to.length || !problems.length) return 0;
  const text = [
    "Something went wrong in KOIN's background work:",
    "",
    ...problems.map((p) => `• ${p}`),
    "",
    `Time: ${new Date().toISOString()}`,
    "The rest of the run carried on. Check the Vercel logs for details.",
  ].join("\n");
  let sent = 0;
  for (const address of to) {
    const r = await sendEmail({ to: address, subject: `[KOIN alert] ${subject}`, text }).catch(() => ({ delivered: false }));
    if (r.delivered) sent++;
  }
  console.error("[koin:alert]", subject, problems);
  return sent;
}

/** Lists the parts of a run result that came back as { error }. */
export function errorsIn(parts: Record<string, unknown>): string[] {
  return Object.entries(parts).flatMap(([name, v]) =>
    v && typeof v === "object" && "error" in v && typeof (v as { error: unknown }).error === "string" ? [`${name}: ${(v as { error: string }).error.slice(0, 300)}`] : [],
  );
}
