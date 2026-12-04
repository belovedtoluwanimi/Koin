"use client";
import { Sparkles } from "lucide-react";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { placeAction } from "@/app/w/[org]/(shell)/groups/actions";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type Kind = "sunday_school" | "house_fellowship";
type Option = { id: string; name: string; location: string | null; leaderName: string | null; members: number };
type Row = { personId: string; firstName: string; lastName: string; status: string; city: string | null; sundaySchoolId: string | null; houseFellowshipId: string | null };

const KIND_LABEL: Record<Kind, string> = { sunday_school: "Sunday school class", house_fellowship: "House fellowship" };

function suggest(city: string | null, options: Option[]) {
  const area = city?.trim().toLowerCase();
  if (!area || area.length < 3) return null;
  return options.find((o) => `${o.name} ${o.location ?? ""}`.toLowerCase().includes(area)) ?? null;
}

async function place(slug: string, personIds: string[], kind: Kind, groupId: string) {
  const fd = new FormData();
  fd.set("kind", kind);
  fd.set("groupId", groupId);
  for (const id of personIds) fd.append("personId", id);
  return placeAction(slug, undefined, fd);
}

/** Who is in which Sunday school class and house fellowship, with quick and bulk placing. */
export function PlacementTable({ slug, rows: initial, kinds, options }: { slug: string; rows: Row[]; kinds: Kind[]; options: Record<Kind, Option[]> }) {
  const [rows, setRows] = useState(initial);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkKind, setBulkKind] = useState<Kind>(kinds[0]!);
  const [bulkGroup, setBulkGroup] = useState("");
  const [pending, start] = useTransition();
  const col = (k: Kind): "sundaySchoolId" | "houseFellowshipId" => (k === "sunday_school" ? "sundaySchoolId" : "houseFellowshipId");

  const suggestions = useMemo(() => {
    const m = new Map<string, Option>();
    if (!kinds.includes("house_fellowship")) return m;
    for (const r of rows) {
      if (r.houseFellowshipId) continue;
      const s = suggest(r.city, options.house_fellowship);
      if (s) m.set(r.personId, s);
    }
    return m;
  }, [rows, kinds, options.house_fellowship]);

  const apply = (ids: string[], kind: Kind, groupId: string, okMessage?: string) =>
    start(async () => {
      const r = await place(slug, ids, kind, groupId);
      if (r?.error) return toast(r.error, "error");
      setRows((cur) => cur.map((row) => (ids.includes(row.personId) ? { ...row, [col(kind)]: groupId || null } : row)));
      toast(okMessage ?? r?.message ?? "Saved.");
    });

  const allSelected = rows.length > 0 && selected.size === rows.length;
  const withSuggestion = [...suggestions.entries()];

  return (
    <div>
      {withSuggestion.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 border-b border-sand-100 bg-emerald-50/60 px-5 py-3 text-[14px] dark:bg-emerald-500/10">
          <Sparkles className="size-4 text-emerald-700" />
          <span>
            {withSuggestion.length === 1 ? "1 person lives in the same area as" : `${withSuggestion.length} people live in the same area as`} one of your house fellowships.
          </span>
          <Button
            size="sm"
            variant="secondary"
            className="ml-auto"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const byGroup = new Map<string, string[]>();
                for (const [pid, g] of withSuggestion) byGroup.set(g.id, [...(byGroup.get(g.id) ?? []), pid]);
                for (const [gid, ids] of byGroup) {
                  const r = await place(slug, ids, "house_fellowship", gid);
                  if (r?.error) return toast(r.error, "error");
                }
                setRows((cur) => cur.map((row) => (suggestions.has(row.personId) ? { ...row, houseFellowshipId: suggestions.get(row.personId)!.id } : row)));
                toast(`Placed ${withSuggestion.length} ${withSuggestion.length === 1 ? "person" : "people"} in the fellowship near them.`);
              })
            }
          >
            Place everyone by area
          </Button>
        </div>
      )}

      {selected.size > 0 && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-sand-100 bg-surface px-5 py-3" data-testid="bulk-bar">
          <span className="text-[14px] font-medium">{selected.size} selected</span>
          {kinds.length > 1 && (
            <Select aria-label="Place in" value={bulkKind} onChange={(e) => (setBulkKind(e.target.value as Kind), setBulkGroup(""))} className="w-auto">
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </Select>
          )}
          <Select aria-label={`Choose a ${KIND_LABEL[bulkKind].toLowerCase()}`} value={bulkGroup} onChange={(e) => setBulkGroup(e.target.value)} className="w-auto min-w-52">
            <option value="">Choose…</option>
            {options[bulkKind].map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
          <Button
            size="sm"
            disabled={!bulkGroup || pending}
            onClick={() => {
              apply([...selected], bulkKind, bulkGroup, `Placed ${selected.size} ${selected.size === 1 ? "person" : "people"}.`);
              setSelected(new Set());
            }}
          >
            Place selected
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[14px]">
          <thead>
            <tr className="border-b border-sand-100 text-left text-[12px] tracking-wide text-sand-500 uppercase">
              <th className="w-10 px-5 py-2.5">
                <input
                  type="checkbox"
                  aria-label="Select everyone"
                  checked={allSelected}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.personId)))}
                  className="size-4 accent-emerald-600"
                />
              </th>
              <th className="px-2 py-2.5 font-medium">Person</th>
              {kinds.map((k) => (
                <th key={k} className="px-2 py-2.5 font-medium">
                  {KIND_LABEL[k]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-sand-100">
            {rows.map((r) => {
              const name = `${r.firstName} ${r.lastName}`.trim();
              const s = suggestions.get(r.personId);
              return (
                <tr key={r.personId} data-testid="placement-row">
                  <td className="px-5 py-2.5">
                    <input
                      type="checkbox"
                      aria-label={`Select ${name}`}
                      checked={selected.has(r.personId)}
                      onChange={() =>
                        setSelected((cur) => {
                          const next = new Set(cur);
                          if (next.has(r.personId)) next.delete(r.personId);
                          else next.add(r.personId);
                          return next;
                        })
                      }
                      className="size-4 accent-emerald-600"
                    />
                  </td>
                  <td className="px-2 py-2.5">
                    <Link href={`/w/${slug}/people/${r.personId}`} className="font-medium hover:underline">
                      {name}
                    </Link>
                    <p className="text-[12px] text-sand-500">
                      {r.status === "member" ? "Member" : "Regular attender"}
                      {r.city ? ` · ${r.city}` : ""}
                    </p>
                  </td>
                  {kinds.map((k) => {
                    const value = r[col(k)] ?? "";
                    return (
                      <td key={k} className="px-2 py-2.5">
                        <Select
                          aria-label={`${KIND_LABEL[k]} for ${name}`}
                          value={value}
                          disabled={pending}
                          onChange={(e) => apply([r.personId], k, e.target.value, e.target.value ? `${name} placed.` : `${name} taken out.`)}
                          className={cn("min-w-48", !value && "border-amber-300 bg-amber-50/50 dark:border-amber-500/40 dark:bg-amber-500/10")}
                        >
                          <option value="">Not placed</option>
                          {options[k].map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name}
                              {o.leaderName ? ` (${o.leaderName})` : ""}
                            </option>
                          ))}
                        </Select>
                        {k === "house_fellowship" && s && !value && <p className="mt-1 text-[12px] text-emerald-700">Suggested: {s.name}</p>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** One Sunday school / house fellowship picker, for the person profile. */
export function PlaceSelect({ slug, personId, kind, value, options, suggestion }: { slug: string; personId: string; kind: Kind; value: string | null; options: { id: string; name: string }[]; suggestion?: string | null }) {
  const [v, setV] = useState(value ?? "");
  const [pending, start] = useTransition();
  return (
    <div>
      <Select
        aria-label={KIND_LABEL[kind]}
        value={v}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          start(async () => {
            const r = await place(slug, [personId], kind, next);
            if (r?.error) return toast(r.error, "error");
            setV(next);
            toast(r?.message ?? "Saved.");
          });
        }}
        className={cn("h-9 text-[14px]", !v && "border-amber-300 bg-amber-50/50 dark:border-amber-500/40 dark:bg-amber-500/10")}
      >
        <option value="">Not placed</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </Select>
      {!v && suggestion && <p className="mt-1 text-[12px] text-emerald-700">Suggested: {suggestion}</p>}
    </div>
  );
}
