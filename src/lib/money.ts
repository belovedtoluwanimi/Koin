/** Money is stored in minor units (kobo for NGN) as integers. */

export const CURRENCIES = ["NGN", "GHS", "KES", "ZAR", "USD", "GBP", "EUR"] as const;

/** "25,000.50" / "₦25000" → 2500050. Returns null for anything that isn't a plain positive amount. */
export function parseAmount(raw: string | number): number | null {
  const s = String(raw).replace(/[,\s₦]/g, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [whole = "0", frac = ""] = s.split(".");
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return Number.isSafeInteger(minor) ? minor : null;
}

export function formatMoney(minor: number, currency = "NGN", opts: { compact?: boolean } = {}) {
  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency,
      notation: opts.compact ? "compact" : "standard",
      minimumFractionDigits: opts.compact || minor % 100 === 0 ? 0 : 2,
      maximumFractionDigits: opts.compact ? 1 : 2,
    }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toLocaleString()}`;
  }
}
