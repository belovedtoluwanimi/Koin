import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Eyebrow({ children, tone = "dark" }: { children: ReactNode; tone?: "dark" | "light" }) {
  return (
    <p className={cn("flex items-center gap-2.5 text-[12px] font-semibold uppercase tracking-[0.16em]", tone === "light" ? "text-emerald-200" : "text-emerald-700")}>
      <span className={cn("h-px w-6", tone === "light" ? "bg-emerald-200/60" : "bg-emerald-600/50")} aria-hidden />
      {children}
    </p>
  );
}

export function Display({ children, className, as: As = "h2" }: { children: ReactNode; className?: string; as?: "h1" | "h2" | "h3" }) {
  return <As className={cn("font-serif text-[40px] leading-[1.02] tracking-[-0.01em] sm:text-[56px] lg:text-[64px]", className)}>{children}</As>;
}

export function Lede({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("max-w-xl text-[17px] leading-relaxed text-sand-600 sm:text-[18px]", className)}>{children}</p>;
}

export function Container({ children, className, id }: { children: ReactNode; className?: string; id?: string }) {
  return (
    <div id={id} className={cn("mx-auto w-full max-w-[1200px] px-5 sm:px-8", className)}>
      {children}
    </div>
  );
}

/** A soft window chrome used to frame app fragments and screenshots. */
export function Frame({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-xl border border-sand-200 bg-surface shadow-[0_30px_80px_-30px_rgb(15_20_18/0.35),0_2px_8px_rgb(15_20_18/0.05)]", className)}>
      <div className="flex h-9 items-center gap-1.5 border-b border-sand-200 bg-sand-50 px-3.5">
        <span className="size-2.5 rounded-full bg-sand-300" />
        <span className="size-2.5 rounded-full bg-sand-300" />
        <span className="size-2.5 rounded-full bg-sand-300" />
        {label && <span className="ml-3 truncate text-[11px] text-sand-500">{label}</span>}
      </div>
      {children}
    </div>
  );
}
