"use client";
import { Check, Search, X } from "lucide-react";
import { useMemo, useRef, useState, useTransition } from "react";
import { setPresenceAction } from "@/app/w/[org]/(shell)/attendance/actions";
import { Avatar } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { label } from "@/lib/constants";
import { cn } from "@/lib/utils";

export type RosterPerson = { id: string; name: string; status: string; phone: string };

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

/** Every search word must start one of the name's words (or match phone digits). */
function matches(p: RosterPerson & { key: string }, words: string[], digits: string) {
  if (digits.length >= 3 && p.phone.includes(digits)) return true;
  return words.length > 0 && words.every((w) => p.key.includes(` ${w}`));
}

/**
 * Tap-to-mark roll-call for the church door. The whole roster is searched on
 * the device (instant on slow networks); each tap saves in the background and
 * rolls back with a message if it fails.
 */
export function RollCall({ slug, occurrenceId, roster, initialPresent }: { slug: string; occurrenceId: string; roster: RosterPerson[]; initialPresent: string[] }) {
  const [present, setPresent] = useState(() => new Set(initialPresent));
  const [order, setOrder] = useState<string[]>(initialPresent);
  const [q, setQ] = useState("");
  const [, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  const indexed = useMemo(() => roster.map((p) => ({ ...p, key: ` ${norm(p.name)}` })), [roster]);
  const byId = useMemo(() => new Map(roster.map((p) => [p.id, p])), [roster]);
  const words = norm(q).split(/\s+/).filter(Boolean);
  const digits = q.replace(/\D/g, "");
  const searching = words.length > 0;
  const results = searching ? indexed.filter((p) => matches(p, words, digits)).slice(0, 40) : [];
  const recent = order.filter((id) => present.has(id)).slice(0, 60).map((id) => byId.get(id)).filter(Boolean) as RosterPerson[];

  const toggle = (p: RosterPerson) => {
    const next = !present.has(p.id);
    const apply = (on: boolean) => {
      setPresent((s) => {
        const n = new Set(s);
        if (on) n.add(p.id);
        else n.delete(p.id);
        return n;
      });
      if (on) setOrder((o) => [p.id, ...o.filter((x) => x !== p.id)]);
    };
    apply(next);
    if (next && searching) {
      setQ("");
      input.current?.focus();
    }
    start(async () => {
      const r = await setPresenceAction(slug, occurrenceId, p.id, next);
      if (r?.error) {
        apply(!next);
        toast(r.error, "error");
      }
    });
  };

  const row = (p: RosterPerson) => {
    const on = present.has(p.id);
    return (
      <li key={p.id}>
        <button
          type="button"
          onClick={() => toggle(p)}
          aria-pressed={on}
          aria-label={`${p.name}${on ? ", present" : ""}`}
          className={cn(
            "flex min-h-14 w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors active:scale-[0.99]",
            on ? "border-emerald-500/40 bg-emerald-50" : "border-sand-200 bg-surface hover:bg-sand-50",
          )}
        >
          <Avatar name={p.name} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-medium text-ink">{p.name}</span>
            <span className="block truncate text-xs text-sand-500">
              {label(p.status)}
              {p.phone && ` · …${p.phone.slice(-4)}`}
            </span>
          </span>
          <span
            className={cn(
              "grid size-9 shrink-0 place-items-center rounded-full border-2 transition-colors",
              on ? "border-emerald-600 bg-emerald-600 text-white" : "border-sand-300 text-transparent",
            )}
            aria-hidden
          >
            <Check className="size-5" strokeWidth={3} />
          </span>
        </button>
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="sticky top-14 z-10 -mx-5 bg-surface/95 px-5 pt-1 pb-3 backdrop-blur lg:top-0">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-sand-400" />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Type a name or phone number"
            aria-label="Find a person"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            className="h-13 w-full rounded-lg border border-sand-200 bg-surface pr-12 pl-11 text-[17px] shadow-card placeholder:text-sand-400 focus:border-emerald-500 focus:ring-3 focus:ring-emerald-500/15 focus:outline-none"
          />
          {q && (
            <button type="button" onClick={() => setQ("")} aria-label="Clear search" className="absolute top-1/2 right-2 grid size-9 -translate-y-1/2 place-items-center rounded-md text-sand-500 hover:bg-sand-100">
              <X className="size-4" />
            </button>
          )}
        </div>
        <p className="mt-2 text-[13px] text-sand-600" role="status" aria-live="polite">
          <span className="tabular font-semibold text-ink">{present.size.toLocaleString()}</span> marked present
        </p>
      </div>

      {searching ? (
        results.length === 0 ? (
          <p className="rounded-lg border border-dashed border-sand-300 px-4 py-6 text-center text-sm text-sand-500">
            No one called &ldquo;{q}&rdquo;. New here? Add them as a visitor from Follow-Up.
          </p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Search results">
            {results.map(row)}
          </ul>
        )
      ) : recent.length === 0 ? (
        <p className="rounded-lg border border-dashed border-sand-300 px-4 py-8 text-center text-sm text-sand-500">
          Search for each person as they arrive and tap their name to mark them present.
        </p>
      ) : (
        <div>
          <p className="mb-2 text-xs font-medium text-sand-500">Marked present{present.size > recent.length ? ` (latest ${recent.length})` : ""}</p>
          <ul className="flex flex-col gap-2" aria-label="Marked present">
            {recent.map(row)}
          </ul>
        </div>
      )}
    </div>
  );
}
