/**
 * KOIN, the company: shown on the legal and contact pages and needed by
 * Paystack to approve live payments. Set these in Vercel → Settings →
 * Environment Variables (they are public, not secrets) and redeploy.
 */
/** "0913 470 9682" → "+2349134709682"; numbers already starting with + or 234 are kept. */
export function internationalPhone(raw: string) {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (raw.trim().startsWith("+")) return `+${digits}`;
  if (digits.startsWith("234")) return `+${digits}`;
  if (digits.startsWith("0") && digits.length === 11) return `+234${digits.slice(1)}`;
  return raw.trim();
}

export const COMPANY = {
  /** Registered business name, as on the CAC certificate (e.g. "KOIN Technologies Ltd"). */
  name: process.env.NEXT_PUBLIC_COMPANY_NAME || "KOIN",
  /** CAC registration number, e.g. "RC 1234567" or "BN 3456789". */
  registration: process.env.NEXT_PUBLIC_COMPANY_RC || "",
  address: process.env.NEXT_PUBLIC_COMPANY_ADDRESS || "",
  email: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "",
  /** E.g. +2348031234567 or 08031234567 (Nigerian numbers get +234 added). Also used for the WhatsApp link. */
  phone: internationalPhone(process.env.NEXT_PUBLIC_SUPPORT_PHONE || ""),
  product: "KOIN",
};

/** Date the legal pages were last changed. Update when their text changes. */
export const LEGAL_UPDATED = "4 December 2026";
