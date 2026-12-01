"use client";
import { useTransition, useState } from "react";
import { assignFollowUpAction, moveStageAction } from "@/app/w/[org]/(shell)/follow-up/actions";
import { Select } from "@/components/ui/form";
import { cn } from "@/lib/utils";

export function StageStepper({
  slug,
  followUpId,
  personId,
  stages,
  currentId,
  canEdit,
}: {
  slug: string;
  followUpId: string;
  personId: string;
  stages: { id: string; name: string }[];
  currentId: string;
  canEdit: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const idx = stages.findIndex((s) => s.id === currentId);
  return (
    <div>
      <ol className="flex gap-1" aria-label="Journey">
        {stages.map((s, i) => (
          <li key={s.id} className="min-w-0 flex-1" title={s.name}>
            <button
              type="button"
              disabled={!canEdit || pending || s.id === currentId}
              onClick={() =>
                start(async () => {
                  const r = await moveStageAction(slug, followUpId, personId, s.id);
                  setError(r?.error ?? null);
                })
              }
              aria-current={s.id === currentId ? "step" : undefined}
              aria-label={`Move to ${s.name}`}
              className={cn("block h-1.5 w-full rounded-full transition-colors", i <= idx ? "bg-emerald-500" : "bg-sand-200", canEdit && s.id !== currentId && "hover:bg-emerald-300 cursor-pointer")}
            />
          </li>
        ))}
      </ol>
      <div className="mt-2 flex items-center justify-between text-[13px]">
        <span className="font-medium text-ink">{stages[idx]?.name}</span>
        <span className="text-sand-500">
          Stage {idx + 1} of {stages.length}
        </span>
      </div>
      {canEdit && (
        <Select
          aria-label="Change journey stage"
          className="mt-3"
          value={currentId}
          disabled={pending}
          onChange={(e) =>
            start(async () => {
              const r = await moveStageAction(slug, followUpId, personId, e.target.value);
              setError(r?.error ?? null);
            })
          }
        >
          {stages.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      )}
      {error && <p className="mt-2 text-[13px] text-danger">{error}</p>}
    </div>
  );
}

export function AssigneeSelect({
  slug,
  followUpId,
  personId,
  team,
  current,
}: {
  slug: string;
  followUpId: string;
  personId: string;
  team: { id: string; name: string }[];
  current: string | null;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div>
      <Select
        aria-label="Follow-up owner"
        value={current ?? ""}
        disabled={pending}
        onChange={(e) =>
          start(async () => {
            const r = await assignFollowUpAction(slug, followUpId, personId, e.target.value);
            setMsg(r?.error ?? null);
          })
        }
      >
        <option value="" disabled>
          Unassigned
        </option>
        {team.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </Select>
      {msg && <p className="mt-1 text-[13px] text-danger">{msg}</p>}
    </div>
  );
}
