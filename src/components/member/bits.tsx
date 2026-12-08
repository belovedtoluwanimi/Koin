import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Section({ title, more, children, className }: { title: string; more?: { href: string; label: string }; children: ReactNode; className?: string }) {
  return (
    <section className={cn("mt-8", className)} aria-label={title}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="text-[19px] font-semibold">{title}</h2>
        {more && (
          <Link href={more.href} className="text-[14px] font-medium text-emerald-700 hover:underline">
            {more.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

export function Tile({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("rounded-xl border border-sand-200 bg-surface p-4 shadow-card", className)}>{children}</div>;
}

export function PageTitle({ children, sub }: { children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 className="font-serif text-[36px] leading-[1.05]">{children}</h1>
      {sub && <p className="mt-2 text-[15px] text-sand-600">{sub}</p>}
    </div>
  );
}
