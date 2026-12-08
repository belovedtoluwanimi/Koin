import { isLocale } from "@/i18n/config";
import { makeT, messagesFor } from "@/i18n/translate";
import { memberChurch } from "@/server/member/auth";

/** Each church's member app installs to the home screen under the church's own name. */
export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await memberChurch(slug);
  if (!c) return new Response("Not found", { status: 404 });
  // Cached and shared, so in the church's own language rather than this visitor's.
  const lang = isLocale(c.language) ? c.language : "en";
  const t = makeT(lang, messagesFor(lang));
  return Response.json(
    {
      name: c.name,
      short_name: c.name.length > 14 ? c.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 6) : c.name,
      description: t("member.manifest", { name: c.name }),
      lang,
      id: `/m/${c.slug}`,
      start_url: `/m/${c.slug}`,
      scope: `/m/${c.slug}`,
      display: "standalone",
      background_color: "#f6f3ec",
      theme_color: "#0e5a46",
      icons: [
        { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=3600" } },
  );
}
