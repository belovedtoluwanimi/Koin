"use client";
import { useActionState, useState } from "react";
import { createPlatformAnnouncementAction, deletePlatformAnnouncementAction } from "@/app/platform/actions";
import { ActionForm } from "@/components/admin/kit";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";

export function PlatformAnnouncementForm({ reach }: { reach: { everyone: number; leaders: number } }) {
  // A fresh, empty form after each post, so nothing is posted twice by accident.
  const [round, setRound] = useState(0);
  const [last, setLast] = useState<string | null>(null);
  return (
    <>
      {last && (
        <p role="status" className="mb-4 rounded-md bg-emerald-50 px-3 py-2 text-[14px] text-emerald-800">
          {last}
        </p>
      )}
      <Form
        key={round}
        reach={reach}
        onPosted={(m) => {
          setLast(m);
          setRound((n) => n + 1);
        }}
      />
    </>
  );
}

function Form({ reach, onPosted }: { reach: { everyone: number; leaders: number }; onPosted: (message: string) => void }) {
  const [audience, setAudience] = useState("everyone");
  const [state, action] = useActionState(async (prev: Parameters<typeof createPlatformAnnouncementAction>[0], fd: FormData) => {
    const res = await createPlatformAnnouncementAction(prev, fd);
    if (res?.ok) onPosted(res.message ?? "Posted.");
    return res;
  }, undefined);
  const fe = state?.fieldErrors;
  const count = audience === "leaders" ? reach.leaders : reach.everyone;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state?.error ? state : undefined} />
      <Field label="Title" error={fe?.title}>
        {(f) => <Input {...f} name="title" required maxLength={120} placeholder="New: send announcements on WhatsApp with pictures" />}
      </Field>
      <Field label="Message" error={fe?.body} hint="*bold* and _italic_ work, and links become clickable.">
        {(f) => <Textarea {...f} name="body" required rows={6} maxLength={4000} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Button text" optional error={fe?.linkLabel}>
          {(f) => <Input {...f} name="linkLabel" maxLength={40} placeholder="Read the guide" />}
        </Field>
        <Field label="Button link" optional error={fe?.linkUrl}>
          {(f) => <Input {...f} name="linkUrl" placeholder="koin.example/guide" />}
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Who should see it?" hint={`Reaches ${count.toLocaleString()} ${count === 1 ? "person" : "people"} today.`}>
          {(f) => (
            <Select {...f} name="audience" value={audience} onChange={(e) => setAudience(e.target.value)}>
              <option value="everyone">Everyone on every church team</option>
              <option value="leaders">Church owners and pastors only</option>
            </Select>
          )}
        </Field>
        <Field label="Show until" optional error={fe?.showUntil} hint="Hide it after this date, e.g. after planned maintenance.">
          {(f) => <Input {...f} name="showUntil" type="date" />}
        </Field>
      </div>
      <Checkbox name="important" label="Mark as important" description="Shows a banner at the top of KOIN until each person reads it." />
      <Checkbox name="email" label="Also send it by email" description={`Emails all ${count.toLocaleString()} ${count === 1 ? "person" : "people"} it's for. Use this for things people must not miss.`} />
      <div>
        <SubmitButton pendingLabel="Posting…">Post to all churches</SubmitButton>
      </div>
    </form>
  );
}

export function DeletePlatformAnnouncement({ id }: { id: string }) {
  return <ActionForm action={deletePlatformAnnouncementAction} values={{ id }} submit="Remove" submitVariant="ghost" className="gap-2" />;
}
