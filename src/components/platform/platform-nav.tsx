import Link from "next/link";
import { cn } from "@/lib/utils";

/** Tabs across the KOIN team's pages. */
export function PlatformNav({ active }: { active: "pilots" | "announcements" }) {
  const tabs = [
    { key: "pilots", label: "Pilot links", href: "/platform" },
    { key: "announcements", label: "Announcements to churches", href: "/platform/announcements" },
  ] as const;
  return (
    <nav aria-label="KOIN team" className="mt-6 flex gap-1 border-b border-sand-200">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={active === t.key ? "page" : undefined}
          className={cn("-mb-px border-b-2 px-3 py-2 text-[14px] font-medium", active === t.key ? "border-emerald-600 text-ink" : "border-transparent text-sand-600 hover:text-ink")}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
