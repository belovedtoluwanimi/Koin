"use client";
import { Check, MessageCircle, RefreshCw, Send, X } from "lucide-react";
import Link from "next/link";
import { useActionState, useState } from "react";
import { assignAbsenceReviewsAction, scanAbsencesAction, sendAbsenceMessageAction, updateAbsenceReviewAction } from "@/app/w/[org]/(shell)/people/absent/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { Avatar, Badge } from "@/components/ui/primitives";
import { withToast } from "@/components/ui/toast";
import { ABSENCE_REVIEW_STATUS_LABELS } from "@/lib/constants";
import { formatDayMonth } from "@/lib/dates";

export type ReviewView = {
  id: string;
  status: keyof typeof ABSENCE_REVIEW_STATUS_LABELS;
  name: string;
  firstName: string;
  personHref: string | null;
  lastSeen: string;
  groupName: string | null;
  assigneeName: string | null;
  because: string | null;
  outcome: string | null;
  draft: string;
  message: { status: string; reason: string | null } | null;
  /** Why each channel can't be used, or null when it can. */
  channels: { whatsapp: string | null; email: string | null };
  waLink: string | null;
};

const BECAUSE: Record<string, string> = {
  group: "leads their group",
  leader: "their assigned leader",
  follow_up: "followed them up",
  pastor: "pastor",
  assigned: "assigned",
};

function SendForm({ slug, review }: { slug: string; review: ReviewView }) {
  const [state, action] = useActionState(withToast(sendAbsenceMessageAction.bind(null, slug, review.id)), undefined);
  const usable = (["whatsapp", "email"] as const).filter((c) => !review.channels[c]);
  const [channel, setChannel] = useState<"whatsapp" | "email">(usable[0] ?? "whatsapp");
  if (state?.ok) return <FormMessage state={state} />;
  const problem = review.channels[channel];
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Send by">
        {(p) => (
          <Select {...p} name="channel" value={channel} onChange={(e) => setChannel(e.target.value as "whatsapp" | "email")}>
            <option value="whatsapp">WhatsApp</option>
            <option value="email">Email</option>
          </Select>
        )}
      </Field>
      {problem && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900" data-testid="absence-consent">
          {problem}
        </p>
      )}
      <Field label="Message" hint="Check it and make it your own. Nothing is sent until you press the button.">
        {(p) => <Textarea {...p} name="body" rows={6} defaultValue={review.draft} required maxLength={4000} />}
      </Field>
      <SubmitButton disabled={!!problem} pendingLabel="Sending…">
        <Send /> Approve and send
      </SubmitButton>
      {review.waLink && (
        <p className="text-[13px] text-sand-500">
          Prefer your own phone?{" "}
          <a href={review.waLink} target="_blank" rel="noopener noreferrer" className="font-medium text-emerald-700 hover:underline">
            Open this message in WhatsApp
          </a>
          , then press “Reached out” to record it.
        </p>
      )}
    </form>
  );
}

function NoteForm({ slug, id, status, label, hint, danger }: { slug: string; id: string; status: "reached_out" | "resolved" | "dismissed"; label: string; hint: string; danger?: boolean }) {
  const [state, action] = useActionState(withToast(updateAbsenceReviewAction.bind(null, slug, id, status)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Note" hint={hint} optional>
        {(p) => <Textarea {...p} name="outcome" rows={3} maxLength={500} />}
      </Field>
      <SubmitButton variant={danger ? "secondary" : "primary"}>{label}</SubmitButton>
    </form>
  );
}

export function AbsenceReviewCard({ slug, review, selectable }: { slug: string; review: ReviewView; selectable: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const closed = review.status === "resolved" || review.status === "dismissed";
  const dialog = (key: string, trigger: React.ReactNode, title: string, body: React.ReactNode, description?: string) => (
    <Dialog open={open === key} onOpenChange={(o) => setOpen(o ? key : null)}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={title} description={description}>
        {body}
      </DialogContent>
    </Dialog>
  );
  return (
    <li className="rounded-lg border border-sand-200 bg-surface p-4 shadow-card" aria-label={review.name}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {selectable && !closed && (
            <input type="checkbox" name="ids" value={review.id} form="bulk-assign" aria-label={`Select ${review.name}`} className="mt-2.5 size-[18px] accent-emerald-600" />
          )}
          <Avatar name={review.name} />
          <div className="min-w-0">
            {review.personHref ? (
              <Link href={review.personHref} className="block truncate text-[15px] font-medium hover:underline">
                {review.name}
              </Link>
            ) : (
              <p className="truncate text-[15px] font-medium">{review.name}</p>
            )}
            <p className="text-[13px] text-sand-500">
              Last seen {formatDayMonth(review.lastSeen)}
              {review.groupName && <> · {review.groupName}</>}
              {" · "}
              {review.assigneeName ? (
                <>
                  With {review.assigneeName}
                  {review.because && BECAUSE[review.because] ? ` (${BECAUSE[review.because]})` : ""}
                </>
              ) : (
                <span className="text-warning">No one assigned</span>
              )}
            </p>
            {review.message && (
              <p className="mt-1 text-[13px] text-sand-600">
                Message {review.message.status === "failed" ? "failed" : review.message.status === "not_sent" ? "not sent" : "sent"}
                {review.message.reason ? ` — ${review.message.reason}` : ""}
              </p>
            )}
            {review.outcome && <p className="mt-1 text-[13px] text-sand-600">“{review.outcome}”</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
          <Badge tone={review.status === "open" ? "warning" : review.status === "reached_out" ? "info" : "neutral"}>{ABSENCE_REVIEW_STATUS_LABELS[review.status]}</Badge>
          {!closed && (
            <>
              {!review.message &&
                dialog(
                  "send",
                  <Button size="sm" variant="subtle">
                    <MessageCircle /> Message {review.firstName}
                  </Button>,
                  `Message ${review.firstName}`,
                  <SendForm slug={slug} review={review} />,
                  "KOIN has drafted this from your church's “We've missed you” template.",
                )}
              {review.status === "open" &&
                dialog(
                  "reached",
                  <Button size="sm" variant="ghost">
                    <Check /> Reached out
                  </Button>,
                  `Reached out to ${review.firstName}`,
                  <NoteForm slug={slug} id={review.id} status="reached_out" label="Save" hint="How you reached them: a call, a visit, a word after service." />,
                )}
              {dialog(
                "resolve",
                <Button size="sm" variant="ghost">
                  <Check /> Resolve
                </Button>,
                `Resolve for ${review.firstName}`,
                <NoteForm slug={slug} id={review.id} status="resolved" label="Resolve" hint="What happened, e.g. travelling for work, back next month." />,
              )}
              {dialog(
                "dismiss",
                <Button size="sm" variant="ghost" aria-label={`Dismiss review for ${review.name}`}>
                  <X /> Dismiss
                </Button>,
                `Dismiss for ${review.firstName}`,
                <NoteForm slug={slug} id={review.id} status="dismissed" label="Dismiss" hint="Why no follow-up is needed, e.g. moved to another city." danger />,
              )}
            </>
          )}
        </div>
      </div>
    </li>
  );
}

export function BulkAssignBar({ slug, team }: { slug: string; team: { id: string; name: string }[] }) {
  const [state, action] = useActionState(withToast(assignAbsenceReviewsAction.bind(null, slug)), undefined);
  return (
    <form id="bulk-assign" action={action} className="mb-3 flex flex-col gap-2 rounded-lg bg-sand-100/70 p-3 sm:flex-row sm:items-center">
      <span className="text-[13px] text-sand-600">Tick people, then give them to:</span>
      <Select name="userId" required defaultValue="" aria-label="Assign selected to" className="sm:max-w-56">
        <option value="" disabled>
          Choose a team member
        </option>
        {team.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </Select>
      <SubmitButton size="sm" variant="secondary">
        Assign selected
      </SubmitButton>
      <FormMessage state={state?.ok ? undefined : state} />
    </form>
  );
}

export function ScanButton({ slug }: { slug: string }) {
  const [state, action] = useActionState(withToast(scanAbsencesAction.bind(null, slug)), undefined);
  return (
    <form action={action}>
      <SubmitButton variant="secondary" pendingLabel="Checking…">
        <RefreshCw /> Check now
      </SubmitButton>
      <FormMessage state={state?.ok ? undefined : state} />
    </form>
  );
}
