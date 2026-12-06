import type { MetadataRoute } from "next";
import { PUBLIC_PAGES } from "@/lib/seo";
import { siteUrl } from "@/lib/site";

/** Only canonical, public pages (src/lib/seo.ts). Workspaces, accounts and sign-in pages are never listed. */
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.map((p) => ({ url: siteUrl(p.path), changeFrequency: p.changeFrequency, priority: p.priority }));
}
