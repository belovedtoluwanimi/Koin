import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { MemberServiceWorker } from "@/components/member/service-worker";
import { ChurchHeader } from "@/components/public/church-header";
import { ThemeToggle } from "@/components/theme/theme-switcher";
import { I18nProvider } from "@/i18n/client";
import { getT } from "@/i18n/server";
import { messagesFor } from "@/i18n/translate";
import { memberChurch } from "@/server/member/auth";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = await memberChurch(slug);
  return {
    title: c ? { default: c.name, template: `%s · ${c.name}` } : (await getT())("common.notFound"),
    robots: { index: false, follow: false },
    manifest: c ? `/m/${slug}/manifest.webmanifest` : undefined,
    appleWebApp: c ? { capable: true, title: c.name, statusBarStyle: "default" } : undefined,
  };
}

export const viewport: Viewport = { themeColor: "#0e5a46" };

/** The member app: a church's own members, signed in with a code. Separate from the team app at /w. */
export default async function MemberLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const c = await memberChurch(slug);
  if (!c) notFound();
  const t = await getT(c.language);
  return (
    <I18nProvider locale={t.locale} messages={messagesFor(t.locale)}>
      <div className="min-h-dvh bg-ivory">
        <div className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(60%_80%_at_50%_0%,rgb(28_111_81/0.10),transparent_70%)]" aria-hidden />
        <div className="relative mx-auto flex min-h-dvh w-full max-w-[600px] flex-col px-5 pt-[max(1.5rem,env(safe-area-inset-top))]">
          <header className="flex items-start justify-between gap-4">
            <ChurchHeader slug={c.slug} name={c.name} logoFileId={c.logoFileId} city={c.city} href={`/m/${c.slug}`} />
            <ThemeToggle className="shrink-0" />
          </header>
          {children}
        </div>
        <MemberServiceWorker />
      </div>
    </I18nProvider>
  );
}
