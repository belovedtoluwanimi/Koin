import { redirect } from "next/navigation";
import { ResendVerification } from "@/components/auth/forms";
import { DemoBanner } from "@/components/demo/demo-banner";
import { Shell } from "@/components/shell/shell";
import { WorkspaceProvider } from "@/components/shell/workspace-context";
import { I18nProvider } from "@/i18n/client";
import { getT } from "@/i18n/server";
import { messagesFor } from "@/i18n/translate";
import { fileUrl } from "@/lib/files";
import { listMyOrganizations, requireOrgPage } from "@/server/authz/context";
import { unreadAnnouncements } from "@/server/services/announcements";
import { myNetworks } from "@/server/services/networks";
import { unreadCount } from "@/server/services/notifications";
import { unreadPlatformAnnouncements } from "@/server/services/platform-announcements";
import Link from "next/link";
import { Megaphone } from "lucide-react";

export default async function WorkspaceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ org: string }> }) {
  const { org: slug } = await params;
  const ctx = await requireOrgPage(slug);
  if (!ctx.org.onboarded && ctx.can("organization.manage")) redirect(`/w/${slug}/setup`);
  const [orgs, unread, news, koin, networks] = await Promise.all([listMyOrganizations(ctx.user.id), unreadCount(ctx), unreadAnnouncements(ctx), unreadPlatformAnnouncements(ctx), myNetworks(ctx.user.id)]);
  // The team's own choice of language (or their browser's); the church's language is for its public pages and member app.
  const t = await getT();
  const toOrg = (o: { slug: string; name: string; logoFileId: string | null }) => ({ slug: o.slug, name: o.name, logoUrl: fileUrl(o.logoFileId) });

  return (
    <I18nProvider locale={t.locale} messages={messagesFor(t.locale)}>
      <WorkspaceProvider
        value={{ slug: ctx.org.slug, name: ctx.org.name, permissions: [...ctx.permissions], userName: ctx.user.name, userId: ctx.user.id, timezone: ctx.org.timezone, badges: { "/announcements": news + koin.count } }}
      >
        <Shell
          org={toOrg(ctx.org)}
          orgs={orgs.map(toOrg)}
          networks={networks}
          unread={unread}
          banner={
            ctx.org.demo || ctx.user.isDemo ? (
              <DemoBanner name={ctx.user.name} />
            ) : koin.important ? (
              <div data-testid="koin-banner" className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-amber-200 bg-amber-50 px-4 py-2 text-center text-[13px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                <Megaphone className="size-4" />
                <span>
                  <strong>{t("shell.fromKoin")}</strong> {koin.important.title}
                </span>
                <Link href={`/w/${slug}/announcements#koin-${koin.important.id}`} className="font-medium underline underline-offset-2">
                  {t("shell.readIt")}
                </Link>
              </div>
            ) : !ctx.user.emailVerified ? (
              <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-warning/20 bg-warning-soft px-4 py-2 text-center text-[13px] text-warning">
                <span>{t("shell.confirmEmail", { email: ctx.user.email })}</span>
                <ResendVerification />
              </div>
            ) : null
          }
        >
          {children}
        </Shell>
      </WorkspaceProvider>
    </I18nProvider>
  );
}
