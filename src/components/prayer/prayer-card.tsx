"use client";
import { withToast } from "@/components/ui/toast";
import { Check, Ellipsis, EyeOff, Flame, HandHeart, Lock, Sparkles, UserPlus, Users } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { answeredAction, assignPrayerAction, prayedAction, setStatusAction, visibilityAction } from "@/app/w/[org]/(shell)/prayer/actions";
import { StatusBadge } from "@/components/app/status";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, SubmitButton, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent, Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/overlay";
import { Avatar, Badge } from "@/components/ui/primitives";
import { label } from "@/lib/constants";
import { cn, relative } from "@/lib/utils";

export type PrayerRow = {
  id: string;
  body: string;
  category: string;
  urgency: string;
  visibility: string;
  status: string;
  prayedCount: number;
  answeredAt: Date | null;
  testimony: string | null;
  createdAt: Date;
  submitterName: string | null;
  personId: string | null;
  assignees: string[];
  assignedToMe: boolean;
  prayedByMe: boolean;
};

const VIS_ICON = { private: Lock, team: Users, community: HandHeart, anonymous: EyeOff } as const;

function AssignForm({ slug, id, team }: { slug: string; id: string; team: { id: string; name: string }[] }) {
  const [state, action] = useActionState(withToast(assignPrayerAction.bind(null, slug, id)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <fieldset className="flex max-h-72 flex-col gap-1 overflow-y-auto">
        <legend className="mb-2 text-[13px] font-medium text-sand-700">Who should carry this in prayer?</legend>
        {team.map((t) => (
          <label key={t.id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-sand-50">
            <input type="checkbox" name="userIds" value={t.id} className="size-4 accent-emerald-600" />
            <Avatar name={t.name} size="xs" />
            <span className="text-sm">{t.name}</span>
          </label>
        ))}
      </fieldset>
      <SubmitButton>Assign</SubmitButton>
    </form>
  );
}

function AnsweredForm({ slug, id }: { slug: string; id: string }) {
  const [state, action] = useActionState(withToast(answeredAction.bind(null, slug, id)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Testimony" hint="Share how God answered — it will encourage the team." optional>
        {(p) => <Textarea {...p} name="testimony" rows={4} />}
      </Field>
      <SubmitButton>Mark as answered</SubmitButton>
    </form>
  );
}

export function PrayerCard({
  slug,
  r,
  team,
  canAssign,
  canManage,
  focused,
  profileHref,
}: {
  slug: string;
  r: PrayerRow;
  team: { id: string; name: string }[];
  canAssign: boolean;
  canManage: boolean;
  focused?: boolean;
  profileHref?: string | null;
}) {
  const [pending, start] = useTransition();
  const [dialog, setDialog] = useState<"assign" | "answered" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const VisIcon = VIS_ICON[r.visibility as keyof typeof VIS_ICON] ?? Users;
  const steward = canManage || r.assignedToMe;
  const closed = r.status === "answered" || r.status === "closed";
  const run = (fn: () => Promise<{ error?: string } | undefined>) =>
    start(async () => {
      const res = await fn();
      setError(res?.error ?? null);
    });

  return (
    <article
      id={`p-${r.id}`}
      className={cn(
        "rounded-lg border bg-surface p-4 shadow-card sm:p-5",
        focused ? "border-emerald-400 ring-3 ring-emerald-500/15" : r.urgency === "urgent" && !closed ? "border-danger/30" : "border-sand-200",
      )}
    >
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <StatusBadge value={r.status} />
        {r.urgency === "urgent" && <StatusBadge value="urgent" />}
        <Badge tone="neutral">{label(r.category)}</Badge>
        <span className="ml-auto flex items-center gap-1 text-xs text-sand-500" title={`Visibility: ${label(r.visibility)}`}>
          <VisIcon className="size-3.5" /> {label(r.visibility)}
        </span>
      </header>
      <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-ink">{r.body}</p>
      {r.testimony && (
        <div className="mt-3 rounded-md bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
            <Sparkles className="size-3.5" /> Answered prayer
          </p>
          {r.testimony}
        </div>
      )}
      <footer className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 text-[13px] text-sand-500">
          {r.submitterName ? (
            profileHref ? (
              <a href={profileHref} className="font-medium text-sand-700 hover:underline">
                {r.submitterName}
              </a>
            ) : (
              <span className="font-medium text-sand-700">{r.submitterName}</span>
            )
          ) : (
            <span className="italic">Anonymous</span>
          )}{" "}
          · {relative(r.createdAt)}
          {r.assignees.length > 0 && <> · with {r.assignees.join(", ")}</>}
          {r.prayedCount > 0 && (
            <>
              {" "}
              · prayed {r.prayedCount} {r.prayedCount === 1 ? "time" : "times"}
            </>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {!closed && (
            <Button size="sm" variant={r.prayedByMe ? "subtle" : "secondary"} loading={pending} disabled={r.prayedByMe} onClick={() => run(() => prayedAction(slug, r.id))}>
              {r.prayedByMe ? <Check /> : <Flame />} {r.prayedByMe ? "Prayed" : "I prayed"}
            </Button>
          )}
          {(canAssign || steward) && (
            <Menu>
              <MenuTrigger asChild>
                <Button size="icon-sm" variant="ghost" aria-label="More actions">
                  <Ellipsis />
                </Button>
              </MenuTrigger>
              <MenuContent>
                {canAssign && !closed && (
                  <MenuItem onSelect={() => setDialog("assign")}>
                    <UserPlus /> Assign
                  </MenuItem>
                )}
                {steward && !closed && (
                  <>
                    <MenuItem onSelect={() => run(() => setStatusAction(slug, r.id, "follow_up"))}>Needs follow-up</MenuItem>
                    <MenuItem onSelect={() => setDialog("answered")}>
                      <Sparkles /> Mark answered
                    </MenuItem>
                    <MenuItem onSelect={() => run(() => setStatusAction(slug, r.id, "closed"))}>Close request</MenuItem>
                  </>
                )}
                {canManage && (
                  <>
                    <MenuSeparator />
                    <MenuLabel>Visibility</MenuLabel>
                    {(["private", "team", "community", "anonymous"] as const).map((v) => (
                      <MenuItem key={v} disabled={v === r.visibility} onSelect={() => run(() => visibilityAction(slug, r.id, v))}>
                        {label(v)}
                      </MenuItem>
                    ))}
                  </>
                )}
              </MenuContent>
            </Menu>
          )}
        </div>
      </footer>
      {error && <p className="mt-2 text-[13px] text-danger">{error}</p>}
      <Dialog open={dialog === "assign"} onOpenChange={(o) => setDialog(o ? "assign" : null)}>
        <DialogContent title="Assign prayer request" size="sm">
          <AssignForm slug={slug} id={r.id} team={team} />
        </DialogContent>
      </Dialog>
      <Dialog open={dialog === "answered"} onOpenChange={(o) => setDialog(o ? "answered" : null)}>
        <DialogContent title="Answered prayer" size="sm">
          <AnsweredForm slug={slug} id={r.id} />
        </DialogContent>
      </Dialog>
    </article>
  );
}
