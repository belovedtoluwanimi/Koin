"use client";
import { CalendarDays, Flame, House, Megaphone, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "", label: "Home", icon: House },
  { href: "/news", label: "News", icon: Megaphone },
  { href: "/events", label: "Events", icon: CalendarDays },
  { href: "/prayer", label: "Prayer", icon: Flame },
  { href: "/me", label: "Me", icon: UserRound },
];

export function MemberNav({ slug }: { slug: string }) {
  const path = usePathname();
  const base = `/m/${slug}`;
  return (
    <nav aria-label="Member app" className="fixed inset-x-0 bottom-0 z-30 border-t border-sand-200 bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur print:hidden">
      <ul className="mx-auto flex max-w-[600px] justify-around">
        {TABS.map((t) => {
          const href = base + t.href;
          const active = t.href ? path.startsWith(href) : path === base;
          return (
            <li key={t.label} className="flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn("flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium", active ? "text-emerald-700" : "text-sand-500 hover:text-ink")}
              >
                <t.icon className="size-5" />
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
