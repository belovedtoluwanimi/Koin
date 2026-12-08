"use client";
import { Toaster } from "@/components/ui/toast";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { Dialog as RDialog } from "radix-ui";
import { Bell, BookOpen, Check, ChevronsUpDown, LockKeyhole, LogOut, Network, Plus, Settings, UserRound, X } from "lucide-react";
import Link from "next/link";
import { startTransition, useState, type ReactNode } from "react";
import { signOutAction } from "@/app/(auth)/actions";
import { KoinLogo, KoinMark } from "@/components/brand/logo";
import { LanguagePicker } from "@/components/language-picker";
import { useT } from "@/i18n/client";
import { Avatar } from "@/components/ui/primitives";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/overlay";
import { cn } from "@/lib/utils";
import { MobileTabBar, SidebarNav } from "./nav-links";
import { SearchPalette } from "./search";
import { useWorkspace } from "./workspace-context";

type Org = { slug: string; name: string; logoUrl: string | null };

function OrgBadge({ org, className }: { org: Org; className?: string }) {
  return org.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={org.logoUrl} alt="" className={cn("size-8 rounded-md object-cover ring-1 ring-sand-200", className)} />
  ) : (
    <span className={cn("grid size-8 place-items-center rounded-md bg-ink text-ivory", className)}>
      <KoinMark className="size-4" />
    </span>
  );
}

type NetworkLink = { slug: string; name: string };

function WorkspaceSwitcher({ current, orgs, networks = [] }: { current: Org; orgs: Org[]; networks?: NetworkLink[] }) {
  const t = useT();
  return (
    <Menu>
      <MenuTrigger className="flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-sand-200/50">
        <OrgBadge org={current} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-ink">{current.name}</span>
          <span className="block text-[11px] text-sand-500">{t("shell.workspace")}</span>
        </span>
        <ChevronsUpDown className="size-4 text-sand-400" />
      </MenuTrigger>
      <MenuContent align="start" className="w-64">
        <MenuLabel>{t("shell.yourChurches")}</MenuLabel>
        {orgs.map((o) => (
          <MenuItem key={o.slug} asChild>
            <Link href={`/w/${o.slug}`}>
              <OrgBadge org={o} className="size-6" />
              <span className="flex-1 truncate">{o.name}</span>
              {o.slug === current.slug && <Check className="!text-emerald-600" />}
            </Link>
          </MenuItem>
        ))}
        {networks.length > 0 && (
          <>
            <MenuSeparator />
            <MenuLabel>{t("shell.yourNetworks")}</MenuLabel>
            {networks.map((n) => (
              <MenuItem key={n.slug} asChild>
                <Link href={`/networks/${n.slug}`}>
                  <Network />
                  <span className="flex-1 truncate">{n.name}</span>
                </Link>
              </MenuItem>
            ))}
          </>
        )}
        <MenuSeparator />
        <MenuItem asChild>
          <Link href="/onboarding">
            <Plus /> {t("shell.createChurch")}
          </Link>
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

function UserMenu({ compact }: { compact?: boolean }) {
  const t = useT();
  const ws = useWorkspace();
  return (
    <Menu>
      <MenuTrigger
        className={cn("flex items-center gap-2.5 rounded-lg text-left transition-colors hover:bg-sand-200/50", compact ? "p-1" : "w-full p-1.5")}
        aria-label={t("shell.accountMenu")}
      >
        <Avatar name={ws.userName} size="sm" />
        {!compact && <span className="min-w-0 flex-1 truncate text-sm font-medium text-sand-800">{ws.userName}</span>}
      </MenuTrigger>
      <MenuContent align={compact ? "end" : "start"} className="w-56">
        <MenuItem asChild>
          <Link href={ws.href("/account")}>
            <UserRound /> {t("shell.account")}
          </Link>
        </MenuItem>
        <MenuItem asChild>
          <Link href={ws.href("/account#notifications")}>
            <Settings /> {t("shell.notificationSettings")}
          </Link>
        </MenuItem>
        <MenuItem asChild>
          <Link href="/account/security">
            <LockKeyhole /> {t("shell.security")}
          </Link>
        </MenuItem>
        <MenuItem asChild>
          <a href="/guide" target="_blank" rel="noopener">
            <BookOpen /> {t("shell.help")}
          </a>
        </MenuItem>
        <MenuSeparator />
        <div className="px-1.5 py-1">
          <p className="px-1 pb-1.5 text-xs font-medium text-sand-500">{t("theme.appearance")}</p>
          <ThemeSwitcher compact className="w-full" />
        </div>
        {/* Keys typed in the select shouldn't drive the menu's type-ahead. */}
        <div className="px-1.5 py-1" onKeyDown={(e) => e.stopPropagation()}>
          <p className="px-1 pb-1 text-xs font-medium text-sand-500">{t("lang.label")}</p>
          <LanguagePicker className="px-1" />
        </div>
        <MenuSeparator />
        {/* Called directly: a <form> inside the menu unmounts before it can submit. */}
        <MenuItem onSelect={() => startTransition(() => signOutAction())}>
          <LogOut /> {t("common.signOut")}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

function Bell_({ unread }: { unread: number }) {
  const t = useT();
  const ws = useWorkspace();
  return (
    <Link
      href={ws.href("/notifications")}
      aria-label={unread ? t("shell.notificationsUnread", { count: unread }) : t("shell.notifications")}
      className="relative grid size-10 place-items-center rounded-md text-sand-600 hover:bg-sand-100 hover:text-ink"
    >
      <Bell className="size-5" strokeWidth={1.8} />
      {unread > 0 && (
        <span className="absolute top-1.5 right-1.5 grid min-w-4 place-items-center rounded-full bg-emerald-600 px-1 text-[10px] font-semibold leading-4 text-white">
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </Link>
  );
}

export function Shell({ org, orgs, networks, unread, banner, children }: { org: Org; orgs: Org[]; networks?: NetworkLink[]; unread: number; banner?: ReactNode; children: ReactNode }) {
  const t = useT();
  const [drawer, setDrawer] = useState(false);

  return (
    <div className="min-h-dvh bg-sand-50">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded-md focus:bg-ink focus:px-3 focus:py-2 focus:text-ivory">
        {t("shell.skip")}
      </a>
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[260px] flex-col border-r border-sand-200 bg-sand-100/60 lg:flex print:hidden">
        <div className="p-3">
          <WorkspaceSwitcher current={org} orgs={orgs} networks={networks} />
        </div>
        <div className="flex-1 overflow-y-auto px-3 pt-2 pb-4 scrollbar-none">
          <SidebarNav />
        </div>
        <div className="border-t border-sand-200 p-3">
          <UserMenu />
          <p className="mt-3 flex items-center gap-1.5 px-1.5 text-[11px] text-sand-400">
            <KoinMark className="size-3" /> {t("shell.tagline")}
          </p>
        </div>
      </aside>

      {/* Mobile drawer */}
      <RDialog.Root open={drawer} onOpenChange={setDrawer}>
        <RDialog.Portal>
          <RDialog.Overlay className="fixed inset-0 z-50 bg-ink/30 data-[state=open]:animate-fade-in lg:hidden" />
          <RDialog.Content className="fixed inset-y-0 left-0 z-50 flex w-[86vw] max-w-[320px] flex-col bg-sand-50 shadow-pop data-[state=open]:animate-fade-in lg:hidden">
            <RDialog.Title className="sr-only">{t("shell.navigation")}</RDialog.Title>
            <RDialog.Description className="sr-only">{t("shell.navigationDesc")}</RDialog.Description>
            <div className="flex items-center gap-2 p-3">
              <div className="flex-1">
                <WorkspaceSwitcher current={org} orgs={orgs} networks={networks} />
              </div>
              <RDialog.Close className="grid size-10 place-items-center rounded-md text-sand-500" aria-label={t("shell.closeNav")}>
                <X className="size-5" />
              </RDialog.Close>
            </div>
            <div className="flex-1 overflow-y-auto px-3 pb-6">
              <SidebarNav onNavigate={() => setDrawer(false)} />
            </div>
          </RDialog.Content>
        </RDialog.Portal>
      </RDialog.Root>

      <div className="lg:pl-[260px] print:pl-0">
        {/* Top bar */}
        <header className="sticky top-0 z-20 print:hidden border-b border-sand-200/80 bg-sand-50/90 backdrop-blur pt-[env(safe-area-inset-top)]">
          <div className="flex h-14 items-center gap-2 px-4 sm:px-6 lg:h-16 lg:px-8">
            <Link href={`/w/${org.slug}`} className="flex min-w-0 flex-1 items-center gap-2 lg:hidden">
              <OrgBadge org={org} className="size-7" />
              <span className="truncate text-[15px] font-semibold">{org.name}</span>
            </Link>
            <div className="hidden flex-1 lg:block">
              <SearchPalette trigger="bar" />
            </div>
            <div className="lg:hidden">
              <SearchPalette trigger="icon" />
            </div>
            <Bell_ unread={unread} />
            <div className="lg:hidden">
              <UserMenu compact />
            </div>
          </div>
          {banner}
        </header>
        <main id="main" className="mx-auto w-full max-w-[1240px] px-4 pt-6 pb-28 sm:px-6 lg:px-8 lg:pt-8 lg:pb-16">
          {children}
        </main>
      </div>
      <MobileTabBar onMore={() => setDrawer(true)} />
      <Toaster />
    </div>
  );
}

export { KoinLogo };
