"use client";
import { CalendarCheck, Ellipsis, Pencil, Trash2 } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { archivePersonAction, recordServiceAttendanceAction, updatePersonAction } from "@/app/w/[org]/(shell)/people/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, SubmitButton, type ActionState } from "@/components/ui/form";
import { Dialog, DialogClose, DialogContent, DialogTrigger, Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/overlay";
import { toast } from "@/components/ui/toast";
import { PersonForm, type FormCustomField, type PersonDefaults } from "./person-form";

export function EditPersonButton({
  slug,
  personId,
  team,
  ministries,
  defaults,
  customFields,
  autoNumber,
}: {
  slug: string;
  personId: string;
  team: { id: string; name: string }[];
  ministries: string[];
  defaults: PersonDefaults;
  customFields?: FormCustomField[];
  autoNumber?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const save = async (prev: ActionState, fd: FormData) => {
    const res = await updatePersonAction(slug, personId, prev, fd);
    if (res?.ok) {
      setOpen(false);
      toast("Profile saved.");
    }
    return res;
  };
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Pencil /> Edit
        </Button>
      </DialogTrigger>
      <DialogContent title="Edit profile" size="lg">
        <PersonForm action={save} team={team} ministries={ministries} defaults={defaults} customFields={customFields} autoNumber={autoNumber} submitLabel="Save changes" />
      </DialogContent>
    </Dialog>
  );
}

function AttendanceForm({ slug, personId }: { slug: string; personId: string }) {
  const [state, action] = useActionState(recordServiceAttendanceAction.bind(null, slug, personId), undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Service date">{(p) => <Input {...p} type="date" name="date" defaultValue={new Date().toISOString().slice(0, 10)} required />}</Field>
      <SubmitButton>Record attendance</SubmitButton>
    </form>
  );
}

export function AttendanceButton({ slug, personId }: { slug: string; personId: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary" size="icon" aria-label="Record attendance" title="Record attendance">
          <CalendarCheck />
        </Button>
      </DialogTrigger>
      <DialogContent title="Record attendance" size="sm">
        <AttendanceForm slug={slug} personId={personId} />
      </DialogContent>
    </Dialog>
  );
}

export function PersonMenu({ slug, personId, name }: { slug: string; personId: string; name: string }) {
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <Button variant="secondary" size="icon" aria-label="More actions">
            <Ellipsis />
          </Button>
        </MenuTrigger>
        <MenuContent>
          <MenuItem destructive onSelect={() => setConfirm(true)}>
            <Trash2 /> Archive person
          </MenuItem>
        </MenuContent>
      </Menu>
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent title={`Archive ${name}?`} description="They'll be removed from the directory and lists. This is recorded in the audit log." size="sm">
          {error && <p className="mb-3 text-sm text-danger">{error}</p>}
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button
              variant="danger"
              loading={pending}
              onClick={() =>
                start(async () => {
                  const r = await archivePersonAction(slug, personId);
                  if (r?.error) setError(r.error);
                })
              }
            >
              Archive
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
