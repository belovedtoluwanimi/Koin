"use client";
import { withToast } from "@/components/ui/toast";
import { CalendarClock, Check, UserRoundPen, X } from "lucide-react";
import { useActionState, useState } from "react";
import { localInputValue } from "@/lib/utils";
import { useWorkspace } from "@/components/shell/workspace-context";
import { cancelTaskAction, completeTaskAction, reassignTaskAction, rescheduleTaskAction } from "@/app/w/[org]/(shell)/follow-up/actions";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";

type Team = { id: string; name: string }[];

function CompleteForm({ slug, taskId, personName }: { slug: string; taskId: string; personName: string }) {
  const [state, action] = useActionState(withToast(completeTaskAction.bind(null, slug, taskId)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="How did it go?" hint="A short note helps the next person who follows up." optional>
        {(p) => <Textarea {...p} name="outcome" rows={3} placeholder={`e.g. Called ${personName} — lovely chat, coming back Sunday`} />}
      </Field>
      <Checkbox name="advance" defaultChecked label="Move their journey to the next stage" />
      <Field label="Schedule the next check-in" optional>
        {(p) => (
          <Select {...p} name="nextInDays" defaultValue="">
            <option value="">No further follow-up for now</option>
            <option value="3">In 3 days</option>
            <option value="7">In a week</option>
            <option value="14">In two weeks</option>
            <option value="30">In a month</option>
          </Select>
        )}
      </Field>
      <SubmitButton pendingLabel="Saving…">Complete follow-up</SubmitButton>
    </form>
  );
}

function RescheduleForm({ slug, taskId }: { slug: string; taskId: string }) {
  const [state, action] = useActionState(withToast(rescheduleTaskAction.bind(null, slug, taskId)), undefined);
  const { timezone } = useWorkspace();
  const [tomorrow] = useState(() => localInputValue(24, timezone));
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="New due date">{(p) => <Input {...p} type="datetime-local" name="dueAt" defaultValue={tomorrow} required />}</Field>
      <SubmitButton>Reschedule</SubmitButton>
    </form>
  );
}

function CancelForm({ slug, taskId }: { slug: string; taskId: string }) {
  const [state, action] = useActionState(withToast(cancelTaskAction.bind(null, slug, taskId)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Why is it no longer needed?" hint="Saved on their timeline, so the team knows what happened." optional>
        {(p) => <Textarea {...p} name="reason" rows={2} maxLength={300} placeholder="e.g. Pastor already visited them; moved to Abuja" />}
      </Field>
      <SubmitButton variant="danger" pendingLabel="Cancelling…">Cancel follow-up</SubmitButton>
    </form>
  );
}

function ReassignForm({ slug, taskId, team, current }: { slug: string; taskId: string; team: Team; current: string | null }) {
  const [state, action] = useActionState(withToast(reassignTaskAction.bind(null, slug, taskId)), undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Assign to">
        {(p) => (
          <Select {...p} name="userId" defaultValue={current ?? ""} required>
            <option value="" disabled>
              Choose a team member
            </option>
            {team.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <SubmitButton>Reassign</SubmitButton>
    </form>
  );
}

export function TaskActions({
  slug,
  task,
  personName,
  team,
  canComplete,
  canEdit,
  canAssign,
}: {
  slug: string;
  task: { id: string; assignedToId: string | null };
  personName: string;
  team: Team;
  canComplete: boolean;
  canEdit: boolean;
  canAssign: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const { userId } = useWorkspace();
  // Team members cancel their own follow-ups; leaders who assign can cancel any.
  const canCancel = canEdit && (canAssign || task.assignedToId === userId);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {canComplete && (
        <Dialog open={open === "complete"} onOpenChange={(o) => setOpen(o ? "complete" : null)}>
          <DialogTrigger asChild>
            <Button size="sm" variant="subtle">
              <Check /> Complete
            </Button>
          </DialogTrigger>
          <DialogContent title={`Follow up with ${personName}`} description="Record how it went and what happens next.">
            <CompleteForm slug={slug} taskId={task.id} personName={personName} />
          </DialogContent>
        </Dialog>
      )}
      {canEdit && (
        <Dialog open={open === "reschedule"} onOpenChange={(o) => setOpen(o ? "reschedule" : null)}>
          <DialogTrigger asChild>
            <Button size="sm" variant="ghost">
              <CalendarClock /> Reschedule
            </Button>
          </DialogTrigger>
          <DialogContent title="Reschedule follow-up" size="sm">
            <RescheduleForm slug={slug} taskId={task.id} />
          </DialogContent>
        </Dialog>
      )}
      {canAssign && (
        <Dialog open={open === "reassign"} onOpenChange={(o) => setOpen(o ? "reassign" : null)}>
          <DialogTrigger asChild>
            <Button size="sm" variant="ghost">
              <UserRoundPen /> Reassign
            </Button>
          </DialogTrigger>
          <DialogContent title="Reassign follow-up" size="sm">
            <ReassignForm slug={slug} taskId={task.id} team={team} current={task.assignedToId} />
          </DialogContent>
        </Dialog>
      )}
      {canCancel && (
        <Dialog open={open === "cancel"} onOpenChange={(o) => setOpen(o ? "cancel" : null)}>
          <DialogTrigger asChild>
            <Button size="sm" variant="ghost" aria-label={`Cancel follow-up with ${personName}`}>
              <X /> Cancel
            </Button>
          </DialogTrigger>
          <DialogContent title="Cancel this follow-up?" description={`${personName} won't appear in anyone's follow-up list for this task.`} size="sm">
            <CancelForm slug={slug} taskId={task.id} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
