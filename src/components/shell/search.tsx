"use client";
import { Dialog as RDialog } from "radix-ui";
import { LoaderCircle, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useWorkspace } from "./workspace-context";

type Result = { type: string; id: string; title: string; subtitle: string; href: string };

/** Global search (⌘K). Results come from the server and are already permission-filtered. */
export function SearchPalette({ trigger }: { trigger: "bar" | "icon" }) {
  const ws = useWorkspace();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [active, setActive] = useState(0);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const term = q.trim();
    abort.current?.abort();
    if (term.length < 2) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    const t = setTimeout(async () => {
      setLoading(true);
      setError(false);
      try {
        const res = await fetch(`/api/v1/orgs/${ws.slug}/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error();
        const json = (await res.json()) as { results: Result[] };
        setResults(json.results);
        setActive(0);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError(true);
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [q, ws.slug]);

  const go = (r: Result) => {
    setOpen(false);
    setQ("");
    setResults([]);
    router.push(ws.href(r.href));
  };
  const shown = q.trim().length >= 2 ? results : [];

  return (
    <RDialog.Root open={open} onOpenChange={setOpen}>
      <RDialog.Trigger asChild>
        {trigger === "bar" ? (
          <button
            type="button"
            className="flex h-9 w-full max-w-md items-center gap-2.5 rounded-md border border-sand-200 bg-surface px-3 text-sm text-sand-400 shadow-card transition-colors hover:border-sand-300"
          >
            <Search className="size-4" />
            <span className="flex-1 text-left">Search people, prayer, care…</span>
            <kbd className="rounded border border-sand-200 bg-sand-50 px-1.5 text-[11px] font-medium text-sand-500">⌘K</kbd>
          </button>
        ) : (
          <button type="button" aria-label="Search" className="grid size-10 place-items-center rounded-md text-sand-600 hover:bg-sand-100">
            <Search className="size-5" />
          </button>
        )}
      </RDialog.Trigger>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-50 bg-ink/30 backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
        <RDialog.Content className="fixed inset-x-3 top-3 z-50 overflow-hidden rounded-xl bg-surface shadow-pop data-[state=open]:animate-rise sm:inset-x-auto sm:left-1/2 sm:top-[14vh] sm:w-full sm:max-w-xl sm:-translate-x-1/2">
          <RDialog.Title className="sr-only">Search</RDialog.Title>
          <RDialog.Description className="sr-only">Search across everything you have access to in {ws.name}</RDialog.Description>
          <div className="flex items-center gap-3 border-b border-sand-200 px-4">
            {loading ? <LoaderCircle className="size-5 animate-spin text-sand-400" /> : <Search className="size-5 text-sand-400" />}
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((a) => Math.min(a + 1, shown.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((a) => Math.max(a - 1, 0));
                } else if (e.key === "Enter" && shown[active]) go(shown[active]);
              }}
              placeholder="Search people, visitors, prayer, care, groups…"
              aria-label="Search"
              role="combobox"
              aria-expanded={shown.length > 0}
              aria-controls="search-results"
              className="h-14 flex-1 bg-transparent text-[15px] outline-none placeholder:text-sand-400"
            />
          </div>
          <ul id="search-results" role="listbox" className="max-h-[60vh] overflow-y-auto p-2">
            {error && <li className="px-3 py-6 text-center text-sm text-danger">We couldn&apos;t search right now. Try again.</li>}
            {!error && q.trim().length >= 2 && !loading && shown.length === 0 && (
              <li className="px-3 py-6 text-center text-sm text-sand-500">No matches you have access to.</li>
            )}
            {q.trim().length < 2 && <li className="px-3 py-6 text-center text-sm text-sand-400">Type at least two letters.</li>}
            {shown.map((r, i) => (
              <li key={`${r.type}-${r.id}`} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(r)}
                  className={cn("flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left", i === active && "bg-sand-100")}
                >
                  <span className="w-20 shrink-0 text-[11px] font-semibold uppercase tracking-wide text-sand-400">{r.type}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">{r.title}</span>
                    <span className="block truncate text-xs capitalize text-sand-500">{r.subtitle.replace("_", " ")}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
