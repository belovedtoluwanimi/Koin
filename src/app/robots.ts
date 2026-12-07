import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

/**
 * Crawling rules. This is not access control: private areas are protected by
 * sign-in and server-side permissions. Sign-in pages and church forms stay
 * crawlable so search engines can see their noindex tags.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/w/", "/api/", "/unsubscribe/", "/app", "/onboarding", "/invite/", "/account/", "/platform", "/film"],
      },
    ],
    sitemap: siteUrl("/sitemap.xml"),
  };
}
