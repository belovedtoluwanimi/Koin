import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A settings section: heading on the left (desktop), content on the right. */
export function Section({ title, description, children, id, className }: { title: string; description?: ReactNode; children: ReactNode; id?: string; className?: string }) {
  return (
    <section id={id} className={cn("grid gap-4 border-t border-sand-200 py-8 first:border-t-0 first:pt-0 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-10", className)}>
      <div>
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {description && <p className="mt-1 text-[13px] leading-relaxed text-sand-500">{description}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
