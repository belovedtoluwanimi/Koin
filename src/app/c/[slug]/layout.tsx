import { notFound } from "next/navigation";
import { LanguagePicker } from "@/components/language-picker";
import { ChurchHeader, PoweredBy } from "@/components/public/church-header";
import { ThemeToggle } from "@/components/theme/theme-switcher";
import { getPublicChurch as findPublicOrganization } from "@/app/c/[slug]/org";
import { I18nProvider } from "@/i18n/client";
import { getT } from "@/i18n/server";
import { messagesFor } from "@/i18n/translate";

export default async function PublicChurchLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const org = await findPublicOrganization(slug);
  if (!org || !org.formsEnabled) notFound();
  const t = await getT(org.language);
  return (
    <I18nProvider locale={t.locale} messages={messagesFor(t.locale)}>
      <div className="min-h-dvh bg-ivory">
        <div className="pointer-events-none fixed inset-x-0 top-0 h-80 bg-[radial-gradient(60%_80%_at_50%_0%,rgb(28_111_81/0.10),transparent_70%)]" aria-hidden />
        <div className="relative mx-auto flex min-h-dvh w-full max-w-[560px] flex-col px-5 pt-8 pb-[max(2rem,env(safe-area-inset-bottom))]">
          <header className="flex items-start justify-between gap-4">
            <ChurchHeader slug={org.slug} name={org.name} logoFileId={org.logoFileId} city={org.city} />
            <ThemeToggle className="shrink-0" />
          </header>
          <main className="flex-1 py-10">{children}</main>
          <footer className="flex flex-col items-center gap-3">
            <LanguagePicker />
            <PoweredBy text={t("public.poweredBy")} />
          </footer>
        </div>
      </div>
    </I18nProvider>
  );
}
