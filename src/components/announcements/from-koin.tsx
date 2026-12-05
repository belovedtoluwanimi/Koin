import { ExternalLink } from "lucide-react";
import { KoinMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { cn, formatDate, relative } from "@/lib/utils";
import { RichText } from "./rich-text";

type Item = { id: string; title: string; body: string; linkUrl: string | null; linkLabel: string | null; important: boolean; read: boolean; createdAt: Date };

/** Announcements from the KOIN team, shown to every church above its own. */
export function FromKoin({ items }: { items: Item[] }) {
  return (
    <section aria-labelledby="from-koin" className="mb-8">
      <h2 id="from-koin" className="mb-3 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.08em] text-sand-500">
        <KoinMark className="size-4" /> From the KOIN team
      </h2>
      <ul className="flex flex-col gap-3">
        {items.map((a) => (
          <li key={a.id} id={`koin-${a.id}`} className="scroll-mt-6">
            <article
              data-testid="from-koin"
              className={cn(
                "rounded-xl border bg-gradient-to-br from-emerald-50/70 to-surface p-5 shadow-card dark:from-emerald-500/10",
                a.important ? "border-amber-300 dark:border-amber-500/50" : "border-emerald-200 dark:border-emerald-500/30",
              )}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="emerald">KOIN</Badge>
                {a.important && <Badge tone="warning">Important</Badge>}
                {!a.read && <Badge tone="neutral">New</Badge>}
              </div>
              <h3 className="mt-1.5 text-[17px] font-semibold tracking-tight">{a.title}</h3>
              <RichText text={a.body} className="mt-1.5 text-[15px] leading-relaxed text-sand-700" />
              {a.linkUrl && (
                <Button asChild size="sm" variant="secondary" className="mt-3">
                  <a href={a.linkUrl} target="_blank" rel="noopener noreferrer">
                    {a.linkLabel || "Find out more"} <ExternalLink />
                  </a>
                </Button>
              )}
              <p className="mt-3 text-[12px] text-sand-500" title={formatDate(a.createdAt)}>
                The KOIN team · {relative(a.createdAt)}
              </p>
            </article>
          </li>
        ))}
      </ul>
    </section>
  );
}
