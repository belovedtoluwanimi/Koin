"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/i18n/client";
import { ADMIN_NAV, MAIN_NAV, visible, type NavItem } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { NAV_ICONS } from "./icons";
import { useWorkspace } from "./workspace-context";

function useActive() {
  const pathname = usePathname();
  const { href } = useWorkspace();
  return (item: NavItem) => {
    const target = href(item.href);
    return item.href === "" ? pathname === target : pathname === target || pathname.startsWith(`${target}/`);
  };
}

export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const t = useT();
  const ws = useWorkspace();
  const isActive = useActive();
  const perms = new Set(ws.permissions);
  const admin = visible(ADMIN_NAV, perms);
  const item = (i: NavItem) => {
    const Icon = NAV_ICONS[i.icon]!;
    const active = isActive(i);
    return (
      <li key={i.href}>
        <Link
          href={ws.href(i.href)}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          className={cn(
            "group flex h-9 items-center gap-3 rounded-md px-2.5 text-[14px] font-medium transition-colors",
            active ? "bg-surface text-ink shadow-card ring-1 ring-sand-200" : "text-sand-600 hover:bg-sand-200/50 hover:text-ink",
          )}
        >
          <Icon className={cn("size-[18px]", active ? "text-emerald-600" : "text-sand-400 group-hover:text-sand-600")} strokeWidth={1.8} />
          {t(i.labelKey)}
          {!!ws.badges?.[i.href] && (
            <span className="ml-auto rounded-full bg-emerald-600 px-1.5 py-px text-[11px] font-semibold text-white" aria-label={t("nav.unread", { count: ws.badges[i.href]! })}>
              {ws.badges[i.href]}
            </span>
          )}
        </Link>
      </li>
    );
  };
  return (
    <nav aria-label={t("nav.workspace")} className="flex flex-col gap-6">
      <ul className="flex flex-col gap-0.5">{visible(MAIN_NAV, perms).map(item)}</ul>
      {admin.length > 0 && (
        <div>
          <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-sand-400">{t("nav.administration")}</p>
          <ul className="flex flex-col gap-0.5">{admin.map(item)}</ul>
        </div>
      )}
    </nav>
  );
}

export function MobileTabBar({ onMore }: { onMore: () => void }) {
  const t = useT();
  const ws = useWorkspace();
  const isActive = useActive();
  const items = visible(MAIN_NAV, new Set(ws.permissions)).filter((i) => i.mobile).slice(0, 4);
  return (
    <nav
      aria-label={t("nav.primary")}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-sand-200 bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden print:hidden"
    >
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${items.length + 1}, minmax(0, 1fr))` }}>
        {items.map((i) => {
          const Icon = NAV_ICONS[i.icon]!;
          const active = isActive(i);
          return (
            <li key={i.href}>
              <Link
                href={ws.href(i.href)}
                aria-current={active ? "page" : undefined}
                className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium", active ? "text-emerald-700" : "text-sand-500")}
              >
                <Icon className="size-[22px]" strokeWidth={active ? 2.1 : 1.7} />
                {t(i.labelKey)}
              </Link>
            </li>
          );
        })}
        <li>
          <button type="button" onClick={onMore} className="flex h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium text-sand-500">
            <span className="grid size-[22px] place-items-center">
              <span className="flex gap-[3px]">
                <span className="size-1 rounded-full bg-current" />
                <span className="size-1 rounded-full bg-current" />
                <span className="size-1 rounded-full bg-current" />
              </span>
            </span>
            {t("nav.more")}
          </button>
        </li>
      </ul>
    </nav>
  );
}
