"use client";
import { GitFork } from "lucide-react";
import { useActionState, useState } from "react";
import { multiplyGroupAction } from "@/app/w/[org]/(shell)/groups/multiply/actions";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import type { MultiplySuggestion } from "@/server/services/multiplication";

type Team = { id: string; name: string }[];

function MultiplyForm({ slug, s, team }: { slug: string; s: MultiplySuggestion; team: Team }) {
  const [state, action] = useActionState(multiplyGroupAction.bind(null, slug, s.groupId), undefined);
  const [going, setGoing] = useState(() => new Set(s.plan.members.filter((m) => m.goes).map((m) => m.personId)));
  const fe = state?.fieldErrors;
  const toggle = (id: string, on: boolean) =>
    setGoing((g) => {
      const next = new Set(g);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Name of the new group" error={fe?.name}>
        {(p) => <Input {...p} name="name" defaultValue={s.plan.name} required />}
      </Field>
      <Field label="Who will lead it?" error={fe?.leaderId} hint="Usually the assistant leader, who has been learning alongside the leader.">
        {(p) => (
          <Select {...p} name="leaderId" defaultValue={s.assistantId ?? ""} required>
            <option value="" disabled>
              Choose a leader
            </option>
            {team.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Meeting day" optional>
          {(p) => <Input {...p} name="meetingDay" defaultValue={s.meetingDay ?? ""} />}
        </Field>
        <Field label="Time" optional>
          {(p) => <Input {...p} name="meetingTime" defaultValue={s.meetingTime ?? ""} />}
        </Field>
        <Field label="Where" optional>
          {(p) => <Input {...p} name="location" placeholder="Whose home?" />}
        </Field>
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-medium">
          Who moves to the new group? <span className="font-normal text-sand-500">({going.size} of {s.plan.members.length})</span>
        </legend>
        {s.plan.area ? (
          <p className="mb-2 text-xs text-sand-500">We&apos;ve ticked the members who live in {s.plan.area}, so both groups stay close to home. Change it as you like.</p>
        ) : (
          <p className="mb-2 text-xs text-sand-500">Tick the members who will go. Add where people live (their city or area) on their profile and we&apos;ll suggest a split next time.</p>
        )}
        <div className="max-h-64 overflow-y-auto rounded-lg border border-sand-200 p-2">
          {s.plan.members.map((m) => (
            <Checkbox
              key={m.personId}
              name="personId"
              value={m.personId}
              checked={going.has(m.personId)}
              onChange={(e) => toggle(m.personId, e.currentTarget.checked)}
              label={m.name}
              description={m.area ?? undefined}
            />
          ))}
        </div>
      </fieldset>
      <SubmitButton>Start the new group</SubmitButton>
    </form>
  );
}

export function MultiplyButton({ slug, s, team }: { slug: string; s: MultiplySuggestion; team: Team }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant={s.stage === "ready" ? "primary" : "secondary"} size="sm">
          <GitFork /> Plan the new group
        </Button>
      </DialogTrigger>
      <DialogContent title={`Multiply ${s.name}`} description="The new group starts straight away. Members who move are told by their leaders, not by KOIN." size="lg">
        <MultiplyForm slug={slug} s={s} team={team} />
      </DialogContent>
    </Dialog>
  );
}
