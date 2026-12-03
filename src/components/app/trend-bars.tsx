import { cn } from "@/lib/utils";

export type TrendPoint = { key: string; label: string; value: number; title?: string };

/**
 * Dependency-free bar chart (CSS heights). The latest bar is emphasised;
 * labels thin out on narrow screens. Accessible via a text summary.
 */
export function TrendBars({
  data,
  label,
  height = 112,
  showValues = true,
  className,
}: {
  data: TrendPoint[];
  label: string;
  height?: number;
  showValues?: boolean;
  className?: string;
}) {
  if (data.length === 0 || data.every((d) => d.value === 0)) {
    return <p className={cn("text-sm text-sand-500", className)}>Not enough data yet.</p>;
  }
  const max = Math.max(...data.map((d) => d.value), 1);
  const bar = height - (showValues ? 18 : 0);
  return (
    <figure className={className}>
      <div className="flex items-end gap-1 sm:gap-1.5" style={{ height }} role="img" aria-label={`${label}: ${data.map((d) => `${d.label} ${d.value}`).join(", ")}`}>
        {data.map((d, i) => {
          const last = i === data.length - 1;
          return (
            <div key={d.key} className="group flex min-w-0 flex-1 flex-col items-center justify-end gap-1" title={d.title ?? `${d.label}: ${d.value.toLocaleString()}`}>
              {showValues && (
                <span className={cn("hidden text-[10px] leading-none tabular sm:block", last ? "font-semibold text-ink" : "text-sand-500")}>
                  {d.value ? d.value.toLocaleString() : ""}
                </span>
              )}
              <div
                className={cn(
                  "w-full rounded-t-[3px] transition-colors",
                  d.value === 0 ? "bg-sand-200" : last ? "bg-emerald-600" : "bg-emerald-500/55 group-hover:bg-emerald-500/80",
                )}
                style={{ height: `${Math.max((d.value / max) * bar, d.value ? 3 : 2)}px` }}
              />
            </div>
          );
        })}
      </div>
      <figcaption className="mt-1.5 flex gap-1 sm:gap-1.5" aria-hidden>
        {data.map((d, i) => {
          // Count back from the latest bar so it is always labelled; labels overflow into their hidden neighbours.
          const back = data.length - 1 - i;
          const dense = data.length > 8;
          return (
            <span
              key={d.key}
              className={cn(
                "flex min-w-0 flex-1 justify-center overflow-visible whitespace-nowrap text-[10px] text-sand-400",
                dense && back % 2 === 1 && "invisible",
                dense && back % 3 !== 0 && "max-sm:invisible",
                dense && back % 3 === 0 && "max-sm:visible",
              )}
            >
              {d.label}
            </span>
          );
        })}
      </figcaption>
    </figure>
  );
}
