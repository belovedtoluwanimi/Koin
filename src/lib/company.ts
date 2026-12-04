/**
 * KOIN, the company: shown on the legal and contact pages and needed by
 * Paystack to approve live payments. Set these in Vercel → Settings →
 * Environment Variables (they are public, not secrets) and redeploy.
 */
export const COMPANY = {
  /** Registered business name, as on the CAC certificate (e.g. "KOIN Technologies Ltd"). */
  name: process.env.NEXT_PUBLIC_COMPANY_NAME || "KOIN",
  /** CAC registration number, e.g. "RC 1234567" or "BN 3456789". */
  registration: process.env.NEXT_PUBLIC_COMPANY_RC || "",
  address: process.env.NEXT_PUBLIC_COMPANY_ADDRESS || "",
  email: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "",
  /** International format, e.g. +2348031234567. Also used for the WhatsApp link. */
  phone: process.env.NEXT_PUBLIC_SUPPORT_PHONE || "",
  product: "KOIN",
};

/** Date the legal pages were last changed. Update when their text changes. */
export const LEGAL_UPDATED = "4 December 2026";
