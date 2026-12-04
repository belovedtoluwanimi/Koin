"use client";
import { toast, withToast } from "@/components/ui/toast";
import { ClipboardCheck, Pencil, Plus, UserMinus, UserPlus } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { addMembersAction, attendanceAction, removeMemberAction, saveGroupAction } from "@/app/w/[org]/(shell)/groups/actions";
import { PersonPicker } from "@/components/app/person-picker";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { Avatar } from "@/components/ui/primitives";

type Team = { id: string; name: string }[];
type GroupDefaults = Partial<{
  name: string;
  description: string | null;
  category: string | null;
  kind: string;
  leaderId: string | null;
  assistantLeaderId: string | null;
  meetingDay: string | null;
  meetingTime: string | null;
  location: string | null;
  isActive: boolean;
}>;

type KindOption = { value: string; label: string };

function GroupForm({
  slug,
  id,
  team,
  defaults = {},
  canChangeLeaders,
  kinds,
}: {
  slug: string;
  id: string | null;
  team: Team;
  defaults?: GroupDefaults;
  canChangeLeaders: boolean;
  kinds: KindOption[];
}) {
  const [state, action] = useActionState(saveGroupAction.bind(null, slug, id), undefined);
  const [kind, setKind] = useState(defaults.kind ?? kinds[0]?.value ?? "small_group");
  const leaderWord = kind === "sunday_school" ? "Teacher" : "Leader";
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      {kinds.length > 1 ? (
        <Field label="Type" hint="Everyone can be in one Sunday school class and one house fellowship.">
          {(p) => (
            <Select {...p} name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              {kinds.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      ) : (
        <input type="hidden" name="kind" value={kind} />
      )}
      <Field label={kind === "sunday_school" ? "Class name" : kind === "house_fellowship" ? "Fellowship name" : "Group name"} error={state?.fieldErrors?.name}>
        {(p) => (
          <Input
            {...p}
            name="name"
            defaultValue={defaults.name}
            required
            placeholder={kind === "sunday_school" ? "Young Adults class" : kind === "house_fellowship" ? "Lekki Phase 1 House Fellowship" : undefined}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category" optional>
          {(p) => <Input {...p} name="category" defaultValue={defaults.category ?? ""} placeholder="Home Cell" />}
        </Field>
        <Field label={kind === "house_fellowship" ? "Area / address" : "Location"} optional hint={kind === "house_fellowship" ? "Used to suggest this fellowship to people who live nearby." : undefined}>
          {(p) => <Input {...p} name="location" defaultValue={defaults.location ?? ""} />}
        </Field>
        <Field label="Meets on" optional>
          {(p) => (
            <Select {...p} name="meetingDay" defaultValue={defaults.meetingDay ?? ""}>
              <option value="">—</option>
              {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d) => (
                <option key={d}>{d}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Time" optional>
          {(p) => <Input {...p} name="meetingTime" defaultValue={defaults.meetingTime ?? ""} placeholder="6:30 PM" />}
        </Field>
        {canChangeLeaders ? (
          <>
            <Field label={leaderWord} optional>
              {(p) => (
                <Select {...p} name="leaderId" defaultValue={defaults.leaderId ?? ""}>
                  <option value="">—</option>
                  {team.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={`Assistant ${leaderWord.toLowerCase()}`} optional>
              {(p) => (
                <Select {...p} name="assistantLeaderId" defaultValue={defaults.assistantLeaderId ?? ""}>
                  <option value="">—</option>
                  {team.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </>
        ) : (
          <>
            <input type="hidden" name="leaderId" value={defaults.leaderId ?? ""} />
            <input type="hidden" name="assistantLeaderId" value={defaults.assistantLeaderId ?? ""} />
          </>
        )}
      </div>
      <Field label="Description" optional>
        {(p) => <Textarea {...p} name="description" defaultValue={defaults.description ?? ""} rows={2} />}
      </Field>
      {id && <Checkbox name="isActive" defaultChecked={defaults.isActive ?? true} label="Group is active" />}
      <SubmitButton>{id ? "Save group" : "Create group"}</SubmitButton>
    </form>
  );
}

export function NewGroupButton({ slug, team, canChangeLeaders, kinds, label = "New group" }: { slug: string; team: Team; canChangeLeaders: boolean; kinds: KindOption[]; label?: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <Plus /> {label}
        </Button>
      </DialogTrigger>
      <DialogContent title="Start a group">
        <GroupForm slug={slug} id={null} team={team} canChangeLeaders={canChangeLeaders} kinds={kinds} />
      </DialogContent>
    </Dialog>
  );
}

export function EditGroupButton(props: { slug: string; id: string; team: Team; defaults: GroupDefaults; canChangeLeaders: boolean; kinds: KindOption[] }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Pencil /> Edit
        </Button>
      </DialogTrigger>
      <DialogContent title="Edit group">
        <GroupForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function AddMembersForm({ slug, id }: { slug: string; id: string }) {
  const [state, action] = useActionState(withToast(addMembersAction.bind(null, slug, id)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <PersonPicker slug={slug} name="personId" multiple label="Add people" />
      <SubmitButton>Add to group</SubmitButton>
    </form>
  );
}

export function AddMembersButton({ slug, id }: { slug: string; id: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <UserPlus /> Add members
        </Button>
      </DialogTrigger>
      <DialogContent title="Add members" size="sm">
        <AddMembersForm slug={slug} id={id} />
      </DialogContent>
    </Dialog>
  );
}

function AttendanceForm({ slug, id, members }: { slug: string; id: string; members: { personId: string; firstName: string; lastName: string }[] }) {
  const [state, action] = useActionState(withToast(attendanceAction.bind(null, slug, id)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Meeting date">{(p) => <Input {...p} type="date" name="date" defaultValue={new Date().toISOString().slice(0, 10)} required />}</Field>
      <fieldset>
        <legend className="mb-2 text-[13px] font-medium text-sand-700">Who was there?</legend>
        <ul className="flex max-h-[45vh] flex-col overflow-y-auto">
          {members.map((m) => (
            <li key={m.personId}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-md px-2 hover:bg-sand-50">
                <input type="checkbox" name="present" value={m.personId} className="size-5 accent-emerald-600" />
                <Avatar name={`${m.firstName} ${m.lastName}`} size="xs" />
                <span className="text-sm">{`${m.firstName} ${m.lastName}`}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <SubmitButton className="sticky bottom-0">Save attendance</SubmitButton>
    </form>
  );
}

export function AttendanceButton({ slug, id, members }: { slug: string; id: string; members: { personId: string; firstName: string; lastName: string }[] }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <ClipboardCheck /> Take attendance
        </Button>
      </DialogTrigger>
      <DialogContent title="Take attendance" description="Recording attendance helps you notice when someone drifts." size="sm">
        <AttendanceForm slug={slug} id={id} members={members} />
      </DialogContent>
    </Dialog>
  );
}

export function RemoveMemberButton({ slug, id, personId, name }: { slug: string; id: string; personId: string; name: string }) {
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  return confirm ? (
    <span className="flex items-center gap-1">
      <Button size="sm" variant="danger" disabled={pending} onClick={() =>
          start(async () => {
            const r = await removeMemberAction(slug, id, personId);
            if (r?.error) toast(r.error, "error");
            else toast(`${name} was removed from the group.`);
          })
        }>
        Remove
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
        Cancel
      </Button>
    </span>
  ) : (
    <Button size="icon-sm" variant="ghost" aria-label={`Remove ${name} from group`} onClick={() => setConfirm(true)}>
      <UserMinus />
    </Button>
  );
}
