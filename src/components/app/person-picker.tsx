"use client";
import { Check, Search, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Avatar } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";

type P = { id: string; name: string; detail: string };

/**
 * Searches the church directory through the permission-checked API and
 * writes the chosen id(s) into hidden inputs named `name`.
 */
export function PersonPicker({
  slug,
  name,
  initial,
  multiple,
  label = "Person",
}: {
  slug: string;
  name: string;
  initial?: P | null;
  multiple?: boolean;
  label?: string;
}) {
  const id = useId();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<P[]>([]);
  const [selected, setSelected] = useState<P[]>(initial ? [initial] : []);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/v1/orgs/${slug}/people?q=${encodeURIComponent(term)}&pageSize=8`, { signal: ctrl.signal });
        if (!res.ok) throw new Error();
        const json = (await res.json()) as { data: { id: string; firstName: string; lastName: string; phone: string | null; email: string | null; status: string }[] };
        setResults(json.data.map((p) => ({ id: p.id, name: `${p.firstName} ${p.lastName}`.trim(), detail: p.phone ?? p.email ?? p.status })));
        setError(false);
        setOpen(true);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError(true);
      }
    }, 200);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q, slug]);

  const choose = (p: P) => {
    setSelected((s) => (multiple ? (s.some((x) => x.id === p.id) ? s : [...s, p]) : [p]));
    setQ("");
    setResults([]);
    setOpen(false);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium text-sand-700">
        {label}
      </label>
      {selected.map((s) => (
        <input key={s.id} type="hidden" name={name} value={s.id} />
      ))}
      {selected.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {selected.map((s) => (
            <li key={s.id} className="flex items-center gap-2 rounded-full border border-sand-200 bg-surface py-1 pr-1 pl-1.5 text-sm shadow-card">
              <Avatar name={s.name} size="xs" />
              {s.name}
              <button
                type="button"
                aria-label={`Remove ${s.name}`}
                onClick={() => setSelected((x) => x.filter((y) => y.id !== s.id))}
                className="grid size-6 place-items-center rounded-full text-sand-500 hover:bg-sand-100"
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {(multiple || selected.length === 0) && (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-sand-400" />
          <input
            id={id}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              if (e.target.value.trim().length < 2) setOpen(false);
            }}
            onFocus={() => results.length && setOpen(true)}
            placeholder="Search by name or phone"
            autoComplete="off"
            role="combobox"
            aria-expanded={open}
            aria-controls={`${id}-list`}
            className="h-11 w-full rounded-md border border-sand-200 bg-surface pr-3 pl-9 text-[15px] shadow-card placeholder:text-sand-400 focus:border-emerald-500 focus:ring-3 focus:ring-emerald-500/15 focus:outline-none sm:h-10 sm:text-sm"
          />
          {open && (
            <ul id={`${id}-list`} role="listbox" className="absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-y-auto rounded-lg border border-sand-200 bg-surface p-1 shadow-pop">
              {results.length === 0 && <li className="px-3 py-3 text-sm text-sand-500">No one found</li>}
              {results.map((p) => {
                const isSel = selected.some((s) => s.id === p.id);
                return (
                  <li key={p.id} role="option" aria-selected={isSel}>
                    <button type="button" onClick={() => choose(p)} className={cn("flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left hover:bg-sand-100")}>
                      <Avatar name={p.name} size="xs" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{p.name}</span>
                        <span className="block truncate text-xs capitalize text-sand-500">{p.detail}</span>
                      </span>
                      {isSel && <Check className="size-4 text-emerald-600" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
      {error && <p className="text-[13px] text-danger">We couldn&apos;t search right now.</p>}
    </div>
  );
}
