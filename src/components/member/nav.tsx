"use client";
import { CalendarDays, Flame, House, Megaphone, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "", label: "member.nav.home", icon: House },
  { href: "/news", label: "member.nav.news", icon: Megaphone },
  { href: "/events", label: "member.nav.events", icon: CalendarDays },
  { href: "/prayer", label: "member.nav.prayer", icon: Flame },
  { href: "/me", label: "member.nav.me", icon: UserRound },
] as const;

export function MemberNav({ slug }: { slug: string }) {
  const t = useT();
  const path = usePathname();
  const base = `/m/${slug}`;
  return (
    <nav aria-label={t("member.nav.label")} className="fixed inset-x-0 bottom-0 z-30 border-t border-sand-200 bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur print:hidden">
      <ul className="mx-auto flex max-w-[600px] justify-around">
        {TABS.map((tab) => {
          const href = base + tab.href;
          const active = tab.href ? path.startsWith(href) : path === base;
          return (
            <li key={tab.label} className="flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn("flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium", active ? "text-emerald-700" : "text-sand-500 hover:text-ink")}
              >
                <tab.icon className="size-5" />
                {t(tab.label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
