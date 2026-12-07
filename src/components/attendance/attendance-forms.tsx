"use client";
import { CalendarPlus, ClipboardList, Pencil, Plus, UsersRound } from "lucide-react";
import { useActionState, useState } from "react";
import { headcountAction, markGroupAction, openOccurrenceAction, saveServiceAction } from "@/app/w/[org]/(shell)/attendance/actions";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormMessage, Input, Select, PendingIcon, SubmitButton, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/overlay";
import { withToast } from "@/components/ui/toast";
import { WEEKDAYS } from "@/lib/constants";

type Service = { id: string; name: string; weekday: number; time: string | null; isActive: boolean };

function ServiceForm({ slug, service }: { slug: string; service?: Service }) {
  const [state, action] = useActionState(withToast(saveServiceAction.bind(null, slug, service?.id ?? null)), undefined);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormMessage state={state} />
      <Field label="Service name" error={state?.fieldErrors?.name}>
        {(p) => <Input {...p} name="name" defaultValue={service?.name} placeholder="First Service" required />}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Day">
          {(p) => (
            <Select {...p} name="weekday" defaultValue={String(service?.weekday ?? 0)}>
              {WEEKDAYS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Starts at" optional error={state?.fieldErrors?.time}>
          {(p) => <Input {...p} name="time" type="time" defaultValue={service?.time ?? ""} />}
        </Field>
      </div>
      {service && <Checkbox name="isActive" defaultChecked={service.isActive} label="Service is active" description="Inactive services are hidden from roll-call." />}
      <SubmitButton>{service ? "Save service" : "Add service"}</SubmitButton>
    </form>
  );
}

export function ServiceButton({ slug, service }: { slug: string; service?: Service }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        {service ? (
          <Button size="icon-sm" variant="ghost" aria-label={`Edit ${service.name}`}>
            <Pencil />
          </Button>
        ) : (
          <Button size="sm" variant="secondary">
            <Plus /> Add service
          </Button>
        )}
      </DialogTrigger>
      <DialogContent title={service ? "Edit service" : "Add a service"} description="Services repeat every week, e.g. First Service on Sundays at 08:00." size="sm">
        <ServiceForm slug={slug} service={service} />
      </DialogContent>
    </Dialog>
  );
}

/** One big button per service: opens (or creates) that service's roll-call for the given date. */
export function OpenServiceButton({ slug, serviceId, date, label, sub }: { slug: string; serviceId: string; date: string; label: string; sub: string }) {
  const [state, action] = useActionState(openOccurrenceAction.bind(null, slug), undefined);
  return (
    <form action={action}>
      <input type="hidden" name="serviceId" value={serviceId} />
      <input type="hidden" name="date" value={date} />
      <button
        type="submit"
        className="flex min-h-16 w-full items-center gap-3 rounded-lg border border-sand-200 bg-surface p-4 text-left shadow-card transition-all hover:border-emerald-500/40 hover:shadow-pop active:translate-y-px"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-700">
          <PendingIcon className="size-5">
            <ClipboardList className="size-5" />
          </PendingIcon>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-semibold text-ink">{label}</span>
          <span className="block truncate text-[13px] text-sand-500">{sub}</span>
        </span>
      </button>
      {state?.error && <FormMessage state={state} className="mt-2" />}
    </form>
  );
}

export function OtherDateButton({ slug, services, defaultDate }: { slug: string; services: Service[]; defaultDate: string }) {
  const [state, action] = useActionState(openOccurrenceAction.bind(null, slug), undefined);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <CalendarPlus /> Another date
        </Button>
      </DialogTrigger>
      <DialogContent title="Record another service" description="Catch up on a past Sunday or a special service." size="sm">
        <form action={action} className="flex flex-col gap-4">
          <FormMessage state={state} />
          <Field label="Service">
            {(p) => (
              <Select {...p} name="serviceId" required>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Date">{(p) => <Input {...p} type="date" name="date" defaultValue={defaultDate} required />}</Field>
          <SubmitButton>Open roll-call</SubmitButton>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function HeadcountForm({
  slug,
  occurrenceId,
  defaults,
}: {
  slug: string;
  occurrenceId: string;
  defaults: { men: number; women: number; children: number; firstTimers: number; notes: string | null };
}) {
  const [state, action] = useActionState(withToast(headcountAction.bind(null, slug, occurrenceId)), undefined);
  const [v, setV] = useState({ men: String(defaults.men || ""), women: String(defaults.women || ""), children: String(defaults.children || "") });
  const total = ["men", "women", "children"].reduce((s, k) => s + (Number(v[k as keyof typeof v]) || 0), 0);
  const fe = state?.fieldErrors;
  const num = (name: "men" | "women" | "children", lbl: string) => (
    <Field label={lbl} error={fe?.[name]}>
      {(p) => (
        <Input
          {...p}
          name={name}
          type="number"
          inputMode="numeric"
          min={0}
          value={v[name]}
          onChange={(e) => setV((s) => ({ ...s, [name]: e.target.value }))}
          className="h-12 text-lg tabular sm:h-11 sm:text-base"
          placeholder="0"
        />
      )}
    </Field>
  );
  return (
    <form action={action} className="flex flex-col gap-4">
      {state?.error && <FormMessage state={state} />}
      <div className="grid grid-cols-3 gap-3">
        {num("men", "Men")}
        {num("women", "Women")}
        {num("children", "Children")}
      </div>
      <Field label="First-timers" hint="Included in the numbers above." error={fe?.firstTimers}>
        {(p) => <Input {...p} name="firstTimers" type="number" inputMode="numeric" min={0} defaultValue={defaults.firstTimers || ""} placeholder="0" className="h-12 text-lg tabular sm:h-11 sm:text-base" />}
      </Field>
      <Field label="Notes" optional>
        {(p) => <Textarea {...p} name="notes" rows={2} defaultValue={defaults.notes ?? ""} placeholder="Rain delayed arrivals; baptism Sunday…" />}
      </Field>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-sand-600">
          Total <span className="tabular text-lg font-semibold text-ink">{total.toLocaleString()}</span>
        </p>
        <SubmitButton>Save headcount</SubmitButton>
      </div>
    </form>
  );
}

export function MarkGroupForm({ slug, occurrenceId, groups }: { slug: string; occurrenceId: string; groups: { id: string; name: string; members: number }[] }) {
  const [state, action] = useActionState(withToast(markGroupAction.bind(null, slug, occurrenceId)), undefined);
  if (groups.length === 0) return <p className="text-sm text-sand-500">No active groups yet.</p>;
  return (
    <form action={action} className="flex flex-col gap-3">
      {state?.error && <FormMessage state={state} />}
      <Field label="Group">
        {(p) => (
          <Select {...p} name="groupId" required defaultValue="">
            <option value="" disabled>
              Choose a group
            </option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.members})
              </option>
            ))}
          </Select>
        )}
      </Field>
      <SubmitButton variant="secondary">
        <UsersRound /> Mark all present
      </SubmitButton>
    </form>
  );
}
