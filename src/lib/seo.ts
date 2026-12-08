import type { Metadata, MetadataRoute } from "next";
import { COMPANY } from "@/lib/company";
import { PLANS } from "@/lib/plans";
import { SITE_URL, siteUrl } from "@/lib/site";

export const SITE_NAME = "KOIN";
export const POSITIONING = "Church Management & Relationship Platform";

/**
 * The public, indexable pages. The sitemap is built from this list, and each
 * page uses pageMetadata() with the same path for its canonical URL.
 * Private areas (workspaces, account, sign-in) are deliberately not here.
 */
export const PUBLIC_PAGES: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/features", priority: 0.9, changeFrequency: "monthly" },
  { path: "/pricing", priority: 0.9, changeFrequency: "monthly" },
  { path: "/demo", priority: 0.8, changeFrequency: "monthly" },
  { path: "/guide", priority: 0.8, changeFrequency: "monthly" },
  { path: "/about", priority: 0.7, changeFrequency: "monthly" },
  { path: "/security", priority: 0.7, changeFrequency: "monthly" },
  { path: "/contact", priority: 0.6, changeFrequency: "yearly" },
  { path: "/signup", priority: 0.6, changeFrequency: "yearly" },
  { path: "/privacy", priority: 0.3, changeFrequency: "yearly" },
  { path: "/terms", priority: 0.3, changeFrequency: "yearly" },
  { path: "/refunds", priority: 0.3, changeFrequency: "yearly" },
];

type Image = { url: string; width?: number; height?: number; alt?: string };

const DEFAULT_SHARE_IMAGE: Image = { url: "/opengraph-image", width: 1200, height: 630, alt: "KOIN — Know your people. Care for them better." };

/**
 * Metadata for a public page: title, description, a self-referencing canonical
 * URL, and matching Open Graph and Twitter tags. Without `images`, the site's
 * default share image (app/opengraph-image) is used.
 */
export function pageMetadata(opts: {
  path: string;
  title: string;
  description: string;
  /** Use the title as is, without " · KOIN" (the home page). */
  absoluteTitle?: boolean;
  /** A different title for link previews (defaults to the page title). */
  shareTitle?: string;
  images?: Image[];
  videos?: { url: string; width?: number; height?: number; type?: string }[];
}): Metadata {
  const url = siteUrl(opts.path);
  const shareTitle = opts.shareTitle ?? (opts.absoluteTitle ? opts.title : `${opts.title} · ${SITE_NAME}`);
  // Setting openGraph on a page replaces the default share image, so name it explicitly (app/opengraph-image.tsx).
  const images = (opts.images ?? [DEFAULT_SHARE_IMAGE]).map((i) => ({ ...i, url: absolute(i.url) }));
  return {
    title: opts.absoluteTitle ? { absolute: opts.title } : opts.title,
    description: opts.description,
    alternates: { canonical: url },
    openGraph: {
      siteName: SITE_NAME,
      type: "website",
      locale: "en_NG",
      url,
      title: shareTitle,
      description: opts.description,
      images,
      ...(opts.videos ? { videos: opts.videos.map((v) => ({ ...v, url: absolute(v.url), secureUrl: absolute(v.url) })) } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: shareTitle,
      description: opts.description,
      images: images.map((i) => i.url),
    },
  };
}

const absolute = (u: string) => (/^https?:\/\//.test(u) ? u : siteUrl(u));

/* ─────────────────────────── Structured data (JSON-LD) ─────────────────────────── */

const ORG_ID = `${SITE_URL}/#organization`;
const SITE_ID = `${SITE_URL}/#website`;

/** KOIN, the company. Only facts that are set in configuration are included. */
export function organizationLd() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORG_ID,
    name: COMPANY.name,
    url: SITE_URL,
    logo: siteUrl("/brand/icon-512.png"),
    description: "KOIN is an independent company building a church management and relationship platform, so every person in a church is known and no one is missed.",
    ...(COMPANY.email ? { email: COMPANY.email } : {}),
    ...(COMPANY.phone ? { telephone: COMPANY.phone } : {}),
    ...(COMPANY.email || COMPANY.phone
      ? { contactPoint: [{ "@type": "ContactPoint", contactType: "customer support", ...(COMPANY.email ? { email: COMPANY.email } : {}), ...(COMPANY.phone ? { telephone: COMPANY.phone } : {}), areaServed: "NG", availableLanguage: "English" }] }
      : {}),
  };
}

export function websiteLd() {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": SITE_ID,
    url: SITE_URL,
    name: SITE_NAME,
    description: `${SITE_NAME} — ${POSITIONING}`,
    inLanguage: "en",
    publisher: { "@id": ORG_ID },
  };
}

/** KOIN, the product. Prices come from the same plan list the pricing page shows; there are no ratings or reviews. */
export function softwareLd() {
  const paid = PLANS.map((p) => p.priceMonthlyMinor / 100);
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: SITE_NAME,
    url: SITE_URL,
    applicationCategory: "BusinessApplication",
    applicationSubCategory: "Church management software",
    operatingSystem: "Web browser (desktop and mobile)",
    description:
      "KOIN is a church management and relationship platform: visitor follow-up, WhatsApp messages, pastoral care, prayer requests, discipleship, Sunday school and house fellowships, attendance, events and serving, in one place.",
    publisher: { "@id": ORG_ID },
    creator: { "@type": "Organization", name: "Grove Connect" },
    offers: {
      "@type": "AggregateOffer",
      priceCurrency: "NGN",
      lowPrice: Math.min(...paid),
      highPrice: Math.max(...paid),
      offerCount: PLANS.length,
      url: siteUrl("/pricing"),
    },
  };
}

/** Home › Page. */
export function breadcrumbLd(trail: { name: string; path: string }[]) {
  const items = [{ name: "Home", path: "/" }, ...trail];
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: siteUrl(it.path) })),
  };
}
