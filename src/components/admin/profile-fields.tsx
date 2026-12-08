"use client";
import { ArrowDown, ArrowUp, EyeOff, Hash, Pencil, Plus, RotateCcw } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { customFieldAction, membershipSettingsAction } from "@/app/w/[org]/(shell)/admin/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, SubmitButton, Switch, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { Badge } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { ActionForm, Hidden, useDialogAction } from "./kit";

type FieldRow = { id: string; label: string; type: string; options: string[]; archived: boolean };
const TYPES = [
  { key: "text", label: "Text" },
  { key: "number", label: "Number" },
  { key: "date", label: "Date" },
  { key: "select", label: "Choice from a list" },
  { key: "yes_no", label: "Yes / no" },
];
const typeLabel = (t: string) => TYPES.find((x) => x.key === t)?.label ?? t;

function FieldDialog({ slug, field, trigger }: { slug: string; field?: FieldRow; trigger: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useDialogAction(customFieldAction, setOpen);
  const [type, setType] = useState(field?.type ?? "text");
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent title={field ? `Edit “${field.label}”` : "Add a profile field"}>
        <form action={formAction} className="flex flex-col gap-4">
          <Hidden values={{ slug, id: field?.id ?? "" }} />
          <FormMessage state={state?.error ? state : undefined} />
          <Field label="Field name" error={state?.fieldErrors?.label}>
            {(p) => <Input {...p} name="label" required maxLength={60} defaultValue={field?.label} placeholder="Baptised?" />}
          </Field>
          <Field label="Kind of answer" hint={field ? "Can't be changed once the field exists." : undefined}>
            {(p) => (
              <Select {...p} name="type" value={type} onChange={(e) => setType(e.target.value)} disabled={!!field}>
                {TYPES.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {field && <input type="hidden" name="type" value={field.type} />}
          {type === "select" && (
            <Field label="Choices" hint="One per line." error={state?.fieldErrors?.options}>
              {(p) => <Textarea {...p} name="options" rows={5} defaultValue={field?.options.join("\n")} placeholder={"Choir\nUshering\nMedia"} />}
            </Field>
          )}
          <SubmitButton>{field ? "Save field" : "Add field"}</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The church's own profile fields: add, rename, reorder, hide. */
export function ProfileFieldsEditor({ slug, fields }: { slug: string; fields: FieldRow[] }) {
  const [pending, start] = useTransition();
  const run = (id: string, intent: string) =>
    start(async () => {
      const fd = new FormData();
      fd.set("slug", slug);
      fd.set("id", id);
      fd.set("intent", intent);
      const r = await customFieldAction(undefined, fd);
      if (r?.error) toast(r.error, "error");
      else if (r?.message) toast(r.message);
    });
  const active = fields.filter((f) => !f.archived);
  const hidden = fields.filter((f) => f.archived);
  return (
    <div className="flex flex-col gap-4">
      {active.length === 0 ? (
        <p className="text-sm text-sand-500">No fields yet. Add things your church records that KOIN doesn&apos;t ask for, like “Baptised?”, “Department” or “Title”.</p>
      ) : (
        <ul className={cn("divide-y divide-sand-100 rounded-md border border-sand-200", pending && "opacity-70")} aria-label="Profile fields">
          {active.map((f, i) => (
            <li key={f.id} className="flex items-center gap-3 px-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{f.label}</span>
                <span className="block truncate text-[12px] text-sand-500">
                  {typeLabel(f.type)}
                  {f.type === "select" && `: ${f.options.join(", ")}`}
                </span>
              </span>
              <Button size="icon" variant="ghost" aria-label={`Move ${f.label} up`} disabled={i === 0 || pending} onClick={() => run(f.id, "up")}>
                <ArrowUp />
              </Button>
              <Button size="icon" variant="ghost" aria-label={`Move ${f.label} down`} disabled={i === active.length - 1 || pending} onClick={() => run(f.id, "down")}>
                <ArrowDown />
              </Button>
              <FieldDialog
                slug={slug}
                field={f}
                trigger={
                  <Button size="icon" variant="ghost" aria-label={`Edit ${f.label}`}>
                    <Pencil />
                  </Button>
                }
              />
              <Button size="icon" variant="ghost" aria-label={`Hide ${f.label}`} disabled={pending} onClick={() => run(f.id, "archive")}>
                <EyeOff />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div>
        <FieldDialog
          slug={slug}
          trigger={
            <Button variant="secondary">
              <Plus /> Add field
            </Button>
          }
        />
      </div>
      {hidden.length > 0 && (
        <div>
          <p className="mb-2 text-[13px] font-medium text-sand-600">Hidden fields (values are kept)</p>
          <ul className="flex flex-wrap gap-2">
            {hidden.map((f) => (
              <li key={f.id}>
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(f.id, "restore")} aria-label={`Restore ${f.label}`}>
                  <RotateCcw /> {f.label}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const preview = (prefix: string, n: number) => `${prefix}${String(Math.max(1, n || 1)).padStart(4, "0")}`;

/** Membership numbers: prefix, automatic numbering, where to count from, and numbering current members. */
export function MembershipNumbersForm({ slug, settings }: { slug: string; settings: { prefix: string; auto: boolean; next: number; unnumbered: number } }) {
  const [auto, setAuto] = useState(settings.auto);
  const [prefix, setPrefix] = useState(settings.prefix);
  const [next, setNext] = useState(settings.next);
  // The box goes away once everyone has a number, so confirm with a toast.
  const [numberState, numberAction] = useActionState(async (prev: Parameters<typeof membershipSettingsAction>[0], fd: FormData) => {
    const r = await membershipSettingsAction(prev, fd);
    if (r?.ok && r.message) toast(r.message);
    return r;
  }, undefined);
  return (
    <div className="flex flex-col gap-5">
      <ActionForm action={membershipSettingsAction} values={{ slug }} submit="Save membership numbers">
        {(state) => (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Prefix" optional hint="Letters before the number, e.g. GCC-" error={state?.fieldErrors?.prefix}>
                {(p) => <Input {...p} name="prefix" maxLength={12} value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="GCC-" />}
              </Field>
              <Field label="Next number" hint={`The next member gets ${preview(prefix, next)}.`} error={state?.fieldErrors?.next}>
                {(p) => <Input {...p} name="next" type="number" min={1} value={next} onChange={(e) => setNext(Number(e.target.value))} />}
              </Field>
            </div>
            <label className="flex items-center justify-between gap-4 rounded-md border border-sand-200 px-4 py-3">
              <span>
                <span className="block text-sm font-medium">Number new members automatically</span>
                <span className="block text-[13px] text-sand-500">When someone becomes a member, they get the next number. You can always type one in by hand.</span>
              </span>
              <Switch checked={auto} onCheckedChange={setAuto} aria-label="Number new members automatically" />
              <input type="hidden" name="auto" value={auto ? "on" : ""} />
            </label>
          </>
        )}
      </ActionForm>
      {settings.unnumbered > 0 && (
        <form action={numberAction} className="flex flex-col gap-3 rounded-md border border-sand-200 bg-sand-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <Hidden values={{ slug, intent: "number" }} />
          <div className="text-sm">
            <p className="font-medium text-ink">
              <Badge className="mr-2 tabular">{settings.unnumbered}</Badge>
              {settings.unnumbered === 1 ? "member doesn't" : "members don't"} have a number yet
            </p>
            <p className="mt-1 text-[13px] text-sand-500">Numbers them in the order they joined, starting from {preview(settings.prefix, settings.next)}.</p>
            <FormMessage state={numberState?.error ? numberState : undefined} />
          </div>
          <SubmitButton variant="secondary">
            <Hash /> Number current members
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
