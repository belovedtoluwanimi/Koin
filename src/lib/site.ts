/**
 * The public website's address: the single source for canonical URLs, the
 * sitemap, robots.txt, Open Graph URLs and structured data.
 *
 * To move KOIN to its own domain, set NEXT_PUBLIC_SITE_URL (for example
 * https://koin.church) in Vercel and redeploy. Nothing else in the SEO code
 * needs to change. The fallback is the current production address.
 */
const FALLBACK_SITE_URL = "https://koin-self.vercel.app";

function normalise(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** e.g. "https://koin-self.vercel.app" (no trailing slash). */
export const SITE_URL = normalise(process.env.NEXT_PUBLIC_SITE_URL) ?? FALLBACK_SITE_URL;

/** The absolute public URL of a path on the site. The home page is the bare origin, as in the sitemap and canonical link. */
export function siteUrl(path = "/"): string {
  if (path === "/" || path === "") return SITE_URL;
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
