import { cn } from "@/lib/utils";

/**
 * The KOIN mark: a K whose arms curve into an open embrace around a single
 * person — fellowship (koinonia) that makes room for one more.
 */
export function KoinMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("shrink-0", className)} role={title ? "img" : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <rect x="4.5" y="4.5" width="5" height="23" rx="2.5" fill="currentColor" />
      <path d="M25 6.5C16 7 11 11 11 16s5 9 14 9.5" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
      <circle cx="21" cy="16" r="3.4" fill="currentColor" />
    </svg>
  );
}

export function KoinLogo({
  className,
  tone = "default",
  size = "md",
  byline = false,
}: {
  className?: string;
  tone?: "default" | "light" | "mono";
  size?: "sm" | "md" | "lg";
  byline?: boolean;
}) {
  const mark = tone === "light" ? "text-ivory" : tone === "mono" ? "text-current" : "text-emerald-600";
  const word = tone === "light" ? "text-ivory" : tone === "mono" ? "text-current" : "text-ink";
  const s = { sm: ["size-5", "text-[15px]"], md: ["size-6", "text-lg"], lg: ["size-9", "text-3xl"] }[size];
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <KoinMark className={cn(s[0], mark)} />
      <span className="flex flex-col leading-none">
        <span className={cn("font-semibold tracking-[0.16em]", s[1], word)}>KOIN</span>
        {byline && <span className={cn("mt-1 text-[10px] tracking-wide opacity-60", word)}>church connection</span>}
      </span>
    </span>
  );
}

export function AppIcon({ className }: { className?: string }) {
  return (
    <span className={cn("grid place-items-center rounded-[22%] bg-emerald-600 text-ivory", className)}>
      <KoinMark className="size-[62%]" />
    </span>
  );
}
