"use client";
import { ArchiveRestore } from "lucide-react";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { bulkPeopleAction, restorePersonAction } from "@/app/w/[org]/(shell)/people/actions";
import { StatusBadge } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { Input, Select, type ActionState, SubmitButton } from "@/components/ui/form";
import { Avatar, Card } from "@/components/ui/primitives";
import { ErasePersonButton } from "@/components/people/erase-person";
import { toast, withToast } from "@/components/ui/toast";
import { label, PERSON_STATUSES } from "@/lib/constants";
import { cn, relative } from "@/lib/utils";

export type PeopleRow = {
  id: string;
  name: string;
  photo?: string | null;
  status: string;
  phone: string | null;
  email: string | null;
  leaderName: string | null;
  lastSeen: string | null;
  detail: string;
  archivedAt: string | null;
  merged: boolean;
};

type Options = { team: { id: string; name: string }[]; groups: { id: string; name: string }[]; tags: string[] };

const ACTIONS = [
  { key: "add_tag", label: "Add a tag", needs: "edit" },
  { key: "remove_tag", label: "Remove a tag", needs: "edit" },
  { key: "status", label: "Change status", needs: "edit" },
  { key: "leader", label: "Assign a leader", needs: "edit" },
  { key: "group", label: "Add to a group", needs: "edit" },
  { key: "archive", label: "Archive", needs: "archive" },
] as const;

function RestoreButton({ slug, id, name }: { slug: string; id: string; name: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="secondary"
      loading={pending}
      aria-label={`Restore ${name}`}
      onClick={() =>
        start(async () => {
          const r = await restorePersonAction(slug, id);
          toast(r?.error ?? r?.message ?? "Restored.", r?.error ? "error" : "success");
        })
      }
    >
      <ArchiveRestore /> Restore
    </Button>
  );
}

/** The People list with tick boxes and bulk changes (up to 500 people). */
export function PeopleTable({
  slug,
  rows,
  total,
  filter,
  canEdit,
  canArchive,
  canErase = false,
  archived,
  options,
}: {
  slug: string;
  rows: PeopleRow[];
  total: number;
  filter: Record<string, string | undefined>;
  canEdit: boolean;
  canArchive: boolean;
  /** The owner can permanently erase an archived person. */
  canErase?: boolean;
  archived: boolean;
  options: Options;
}) {
  const base = `/w/${slug}/people`;
  const selectable = !archived && (canEdit || canArchive);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [everyone, setEveryone] = useState(false);
  const [type, setType] = useState<string>(canEdit ? "add_tag" : "archive");
  const [, action] = useActionState(async (prev: ActionState, fd: FormData) => {
    const r = await withToast(bulkPeopleAction.bind(null, slug))(prev, fd);
    if (r?.ok) {
      setPicked(new Set());
      setEveryone(false);
    }
    return r;
  }, undefined);

  const allOnPage = rows.length > 0 && rows.every((r) => picked.has(r.id));
  const count = everyone ? total : picked.size;
  const toggle = (id: string) => {
    setEveryone(false);
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };
  const toggleAll = () => {
    setEveryone(false);
    setPicked(allOnPage ? new Set() : new Set(rows.map((r) => r.id)));
  };
  const actions = ACTIONS.filter((a) => (a.needs === "edit" ? canEdit : canArchive));

  const check = (r: PeopleRow) =>
    selectable && (
      <input
        type="checkbox"
        className="relative z-10 size-4 accent-emerald-600"
        checked={everyone || picked.has(r.id)}
        onChange={() => toggle(r.id)}
        aria-label={`Select ${r.name}`}
      />
    );

  return (
    <>
      {selectable && count > 0 && (
        <form
          action={action}
          onSubmit={(e) => {
            const what = actions.find((a) => a.key === type)?.label.toLowerCase();
            if ((type === "archive" || count > 25) && !confirm(`${what} for ${count} ${count === 1 ? "person" : "people"}?`)) e.preventDefault();
          }}
          className="sticky top-2 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 shadow-pop"
          aria-label="Change selected people"
        >
          <p className="px-1 text-sm font-medium" aria-live="polite">
            {count} selected
          </p>
          {allOnPage && !everyone && total > rows.length && (
            <button type="button" className="text-sm text-emerald-700 underline" onClick={() => setEveryone(true)}>
              Select all {total} matching
            </button>
          )}
          <input type="hidden" name="scope" value={everyone ? "filter" : "ids"} />
          {everyone
            ? Object.entries(filter).map(([k, v]) => v && <input key={k} type="hidden" name={`f_${k}`} value={v} />)
            : [...picked].map((id) => <input key={id} type="hidden" name="ids" value={id} />)}
          <Select name="type" value={type} onChange={(e) => setType(e.target.value)} aria-label="Change" className="h-9 w-auto">
            {actions.map((a) => (
              <option key={a.key} value={a.key}>
                {a.label}
              </option>
            ))}
          </Select>
          {(type === "add_tag" || type === "remove_tag") && (
            <>
              <Input name="value" list="people-tags" placeholder="Tag" aria-label="Tag" className="h-9 w-40" maxLength={40} required />
              <datalist id="people-tags">
                {options.tags.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </>
          )}
          {type === "status" && (
            <Select name="value" aria-label="New status" className="h-9 w-auto">
              {PERSON_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </Select>
          )}
          {type === "leader" && (
            <Select name="value" aria-label="Leader" className="h-9 w-auto">
              <option value="">No one</option>
              {options.team.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
          {type === "group" && (
            <Select name="value" aria-label="Group" className="h-9 w-auto" required>
              {options.groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </Select>
          )}
          <SubmitButton size="sm" variant={type === "archive" ? "danger" : "primary"}>
            Apply
          </SubmitButton>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setPicked(new Set());
              setEveryone(false);
            }}
          >
            Clear
          </Button>
          <p className="w-full px-1 text-[12px] text-sand-600">Up to 500 people at a time. Every change is recorded in the audit log.</p>
        </form>
      )}

      {/* Desktop table */}
      <Card className="hidden overflow-hidden md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-sand-200 bg-sand-50/60 text-left text-xs font-medium text-sand-500">
              {selectable && (
                <th className="w-10 py-3 pl-5">
                  <input type="checkbox" className="size-4 accent-emerald-600" checked={allOnPage} onChange={toggleAll} aria-label="Select everyone on this page" />
                </th>
              )}
              <th className={cn("py-3 font-medium", selectable ? "px-3" : "px-5")}>Name</th>
              <th className="px-3 py-3 font-medium">Status</th>
              <th className="px-3 py-3 font-medium">Contact</th>
              <th className="px-3 py-3 font-medium">{archived ? "Archived" : "Leader"}</th>
              <th className="px-5 py-3 text-right font-medium">{archived ? "" : "Last seen"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-sand-100">
            {rows.map((p) => (
              <tr key={p.id} className={cn("group relative hover:bg-sand-50", picked.has(p.id) && "bg-emerald-50/50")}>
                {selectable && <td className="py-3 pl-5">{check(p)}</td>}
                <td className={cn("py-3", selectable ? "px-3" : "px-5")}>
                  {archived ? (
                    <span className="flex items-center gap-3">
                      <Avatar name={p.name} src={p.photo} size="sm" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">{p.name}</span>
                        {p.merged && <span className="block text-xs text-sand-500">Merged into another record</span>}
                      </span>
                    </span>
                  ) : (
                    <Link href={`${base}/${p.id}`} className="flex items-center gap-3 after:absolute after:inset-0">
                      <Avatar name={p.name} src={p.photo} size="sm" />
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-ink">{p.name}</span>
                        {p.detail && <span className="block truncate text-xs text-sand-500">{p.detail}</span>}
                      </span>
                    </Link>
                  )}
                </td>
                <td className="px-3 py-3">
                  <StatusBadge value={p.status} />
                </td>
                <td className="px-3 py-3 text-sand-600">
                  <span className="block truncate">{p.phone ?? "—"}</span>
                  <span className="block max-w-56 truncate text-xs text-sand-500">{p.email}</span>
                </td>
                <td className="px-3 py-3 text-sand-600">{archived ? relative(p.archivedAt) : (p.leaderName ?? <span className="text-sand-400">—</span>)}</td>
                <td className="px-5 py-3 text-right text-sand-500 tabular">
                  {archived
                    ? !p.merged && (
                        <span className="inline-flex gap-1">
                          {canArchive && <RestoreButton slug={slug} id={p.id} name={p.name} />}
                          {canErase && <ErasePersonButton slug={slug} id={p.id} name={p.name} />}
                        </span>
                      )
                    : p.lastSeen
                      ? relative(p.lastSeen)
                      : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* Mobile cards */}
      <ul className="flex flex-col gap-2 md:hidden">
        {rows.map((p) => (
          <li key={p.id} className="flex items-center gap-2">
            {selectable && <span className="pl-1">{check(p)}</span>}
            {archived ? (
              <div className="flex flex-1 items-center gap-3 rounded-lg border border-sand-200 bg-surface p-3.5 shadow-card">
                <Avatar name={p.name} src={p.photo} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">{p.name}</span>
                  <span className="block truncate text-[13px] text-sand-500">{p.merged ? "Merged into another record" : `Archived ${relative(p.archivedAt)}`}</span>
                </span>
                {!p.merged && canArchive && <RestoreButton slug={slug} id={p.id} name={p.name} />}
                {!p.merged && canErase && <ErasePersonButton slug={slug} id={p.id} name={p.name} />}
              </div>
            ) : (
              <Link href={`${base}/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg border border-sand-200 bg-surface p-3.5 shadow-card active:bg-sand-50">
                <Avatar name={p.name} src={p.photo} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">{p.name}</span>
                  <span className="block truncate text-[13px] text-sand-500">{[p.phone ?? p.email ?? "No contact details", p.detail].filter(Boolean).join(" · ")}</span>
                </span>
                <StatusBadge value={p.status} />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
