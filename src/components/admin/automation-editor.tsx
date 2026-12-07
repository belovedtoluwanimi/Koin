"use client";
import { ArrowDown, ArrowUp, Plus, Search, Trash2 } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { previewAction, saveAutomationAction } from "@/app/w/[org]/(shell)/admin/automations/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, SubmitButton } from "@/components/ui/form";
import { withToast } from "@/components/ui/toast";
import { AUTOMATION_TRIGGERS, GROUP_KIND_CONDITIONS, STEP_TYPES, triggerInfo, type StepType } from "@/lib/automations";
import { CONTACT_METHODS, label } from "@/lib/constants";
import type { AutomationConditions, AutomationStep } from "@/server/db/schema";

type Options = { templates: { key: string; name: string }[]; pathways: { id: string; name: string }[]; roles: { key: string; name: string }[] };
export type AutomationDraft = { name: string; trigger: string; conditions: AutomationConditions; steps: AutomationStep[] };

const STATUSES = ["visitor", "regular", "member", "inactive"] as const;

function newStep(type: StepType, o: Options): AutomationStep {
  switch (type) {
    case "send_template":
      return { type, templateKey: o.templates[0]?.key ?? "", delayHours: 0 };
    case "create_task":
      return { type, title: "Check in", method: "call", dueInHours: 48 };
    case "assign_round_robin":
      return { type, roleKey: "followup_team" };
    case "notify_assignee":
      return { type };
    case "notify_role":
      return { type, roleKey: "pastor" };
    case "add_tag":
      return { type, tag: "" };
    case "enrol_pathway":
      return { type, pathwayId: o.pathways[0]?.id ?? "" };
  }
}

function StepFields({ step, o, set }: { step: AutomationStep; o: Options; set: (s: AutomationStep) => void }) {
  switch (step.type) {
    case "send_template":
      return (
        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <Field label="Template">
            {(p) => (
              <Select {...p} value={step.templateKey} onChange={(e) => set({ ...step, templateKey: e.target.value })}>
                {o.templates.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="When" hint="After the event">
            {(p) => (
              <Select {...p} value={String(step.delayHours ?? 0)} onChange={(e) => set({ ...step, delayHours: Number(e.target.value) })}>
                <option value="0">Straight away</option>
                <option value="1">1 hour later</option>
                <option value="3">3 hours later</option>
                <option value="24">1 day later</option>
                <option value="72">3 days later</option>
                <option value="168">1 week later</option>
              </Select>
            )}
          </Field>
        </div>
      );
    case "create_task":
      return (
        <div className="grid gap-3 sm:grid-cols-[1fr_150px_150px]">
          <Field label="Task">{(p) => <Input {...p} value={step.title} maxLength={120} onChange={(e) => set({ ...step, title: e.target.value })} />}</Field>
          <Field label="How">
            {(p) => (
              <Select {...p} value={step.method} onChange={(e) => set({ ...step, method: e.target.value as typeof step.method })}>
                {CONTACT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {label(m)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Due within" hint="hours">
            {(p) => <Input {...p} type="number" min={1} max={720} value={step.dueInHours} onChange={(e) => set({ ...step, dueInHours: Number(e.target.value) })} />}
          </Field>
        </div>
      );
    case "assign_round_robin":
    case "notify_role":
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={step.type === "assign_round_robin" ? "Take turns between" : "Everyone with the role"}>
            {(p) => (
              <Select {...p} value={step.roleKey ?? ""} onChange={(e) => set({ ...step, roleKey: e.target.value })}>
                {o.roles.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {step.type === "notify_role" && (
            <Field label="Note" optional>
              {(p) => <Input {...p} value={step.message ?? ""} maxLength={300} onChange={(e) => set({ ...step, message: e.target.value })} />}
            </Field>
          )}
        </div>
      );
    case "notify_assignee":
      return <Field label="Note" optional>{(p) => <Input {...p} value={step.message ?? ""} maxLength={300} onChange={(e) => set({ ...step, message: e.target.value })} />}</Field>;
    case "add_tag":
      return <Field label="Tag">{(p) => <Input {...p} value={step.tag} maxLength={40} placeholder="e.g. new-believer" onChange={(e) => set({ ...step, tag: e.target.value })} />}</Field>;
    case "enrol_pathway":
      return o.pathways.length === 0 ? (
        <p className="text-[13px] text-warning">Create a discipleship pathway first.</p>
      ) : (
        <Field label="Pathway">
          {(p) => (
            <Select {...p} value={step.pathwayId} onChange={(e) => set({ ...step, pathwayId: e.target.value })}>
              {o.pathways.map((pw) => (
                <option key={pw.id} value={pw.id}>
                  {pw.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      );
  }
}

export function AutomationEditor({ slug, id, initial, options }: { slug: string; id: string | null; initial: AutomationDraft; options: Options }) {
  const [d, setD] = useState<AutomationDraft>(initial);
  const [adding, setAdding] = useState<StepType>("send_template");
  const [state, action] = useActionState(withToast(saveAutomationAction.bind(null, slug, id)), undefined);
  const [preview, setPreview] = useState<{ count: number; sample: { id: string; firstName: string; lastName: string }[] } | { error: string } | null>(null);
  const [previewing, startPreview] = useTransition();
  const c = d.conditions;
  const setC = (patch: Partial<AutomationConditions>) => {
    setPreview(null);
    setD({ ...d, conditions: { ...c, ...patch } });
  };
  const setStep = (i: number, s: AutomationStep) => setD({ ...d, steps: d.steps.map((x, j) => (j === i ? s : x)) });
  const move = (i: number, by: number) => {
    const steps = [...d.steps];
    const [s] = steps.splice(i, 1);
    steps.splice(i + by, 0, s!);
    setD({ ...d, steps });
  };
  const runPreview = () =>
    startPreview(async () => {
      const r = await previewAction(slug, c);
      setPreview(r?.error ? { error: r.error } : (r?.data as { count: number; sample: { id: string; firstName: string; lastName: string }[] }));
    });

  return (
    <form action={action} className="flex flex-col gap-6">
      <FormMessage state={state} />
      <input type="hidden" name="definition" value={JSON.stringify(d)} />
      <Field label="Name">{(p) => <Input {...p} value={d.name} maxLength={80} onChange={(e) => setD({ ...d, name: e.target.value })} placeholder="e.g. Welcome new members" required />}</Field>

      <section aria-labelledby="when" className="rounded-lg border border-sand-200 p-4">
        <h2 id="when" className="mb-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-sand-500">
          When
        </h2>
        <Field label="This happens" hint={triggerInfo(d.trigger)?.description}>
          {(p) => (
            <Select {...p} value={d.trigger} onChange={(e) => setD({ ...d, trigger: e.target.value })}>
              {AUTOMATION_TRIGGERS.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </section>

      <section aria-labelledby="if" className="rounded-lg border border-sand-200 p-4">
        <h2 id="if" className="mb-1 text-[13px] font-semibold uppercase tracking-[0.08em] text-sand-500">
          If
        </h2>
        <p className="mb-3 text-[13px] text-sand-500">Optional. Leave everything empty to include everyone.</p>
        <fieldset className="mb-3">
          <legend className="mb-1.5 text-sm font-medium">Status</legend>
          <div className="flex flex-wrap gap-2">
            {STATUSES.map((s) => (
              <label key={s} className="flex h-9 cursor-pointer items-center gap-2 rounded-md border border-sand-200 px-3 text-sm has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50">
                <input
                  type="checkbox"
                  className="accent-emerald-600"
                  checked={c.statuses?.includes(s) ?? false}
                  onChange={(e) => setC({ statuses: e.target.checked ? [...(c.statuses ?? []), s] : (c.statuses ?? []).filter((x) => x !== s) })}
                />
                {label(s)}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Has the tag" optional>
            {(p) => <Input {...p} value={c.tag ?? ""} maxLength={40} onChange={(e) => setC({ tag: e.target.value || undefined })} />}
          </Field>
          <Field label="Groups" optional>
            {(p) => (
              <Select {...p} value={c.groupKind ?? ""} onChange={(e) => setC({ groupKind: e.target.value || undefined })}>
                <option value="">Any</option>
                {GROUP_KIND_CONDITIONS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Age from" optional>
            {(p) => <Input {...p} type="number" min={0} max={120} value={c.ageMin ?? ""} onChange={(e) => setC({ ageMin: e.target.value === "" ? undefined : Number(e.target.value) })} />}
          </Field>
          <Field label="Age to" optional>
            {(p) => <Input {...p} type="number" min={0} max={120} value={c.ageMax ?? ""} onChange={(e) => setC({ ageMax: e.target.value === "" ? undefined : Number(e.target.value) })} />}
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button type="button" size="sm" variant="secondary" onClick={runPreview} disabled={previewing}>
            <Search /> {previewing ? "Checking…" : "Who matches today?"}
          </Button>
          {preview && "error" in preview && <span className="text-[13px] text-danger">{preview.error}</span>}
          {preview && "count" in preview && (
            <span className="text-[13px] text-sand-600" data-testid="automation-preview">
              {preview.count === 1 ? "1 person matches" : `${preview.count} people match`}
              {preview.sample.length > 0 && `: ${preview.sample.map((p) => `${p.firstName} ${p.lastName}`.trim()).join(", ")}${preview.count > preview.sample.length ? "…" : ""}`}. Nothing is sent.
            </span>
          )}
        </div>
      </section>

      <section aria-labelledby="then" className="rounded-lg border border-sand-200 p-4">
        <h2 id="then" className="mb-3 text-[13px] font-semibold uppercase tracking-[0.08em] text-sand-500">
          Then
        </h2>
        <ol className="flex flex-col gap-3">
          {d.steps.map((s, i) => (
            <li key={i} className="rounded-md border border-sand-200 bg-sand-50/60 p-3" aria-label={`Step ${i + 1}`}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-sm font-medium">
                  {i + 1}. {STEP_TYPES.find((t) => t.key === s.type)?.label}
                </p>
                <div className="flex gap-1">
                  <Button type="button" size="icon" variant="ghost" aria-label={`Move step ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp />
                  </Button>
                  <Button type="button" size="icon" variant="ghost" aria-label={`Move step ${i + 1} down`} disabled={i === d.steps.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown />
                  </Button>
                  <Button type="button" size="icon" variant="ghost" aria-label={`Remove step ${i + 1}`} onClick={() => setD({ ...d, steps: d.steps.filter((_, j) => j !== i) })}>
                    <Trash2 />
                  </Button>
                </div>
              </div>
              <StepFields step={s} o={options} set={(x) => setStep(i, x)} />
            </li>
          ))}
        </ol>
        {d.steps.length < 10 && (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <Field label="Add a step" className="min-w-56">
              {(p) => (
                <Select {...p} value={adding} onChange={(e) => setAdding(e.target.value as StepType)}>
                  {STEP_TYPES.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Button type="button" variant="secondary" onClick={() => setD({ ...d, steps: [...d.steps, newStep(adding, options)] })}>
              <Plus /> Add
            </Button>
          </div>
        )}
        <p className="mt-2 text-[13px] text-sand-500">{STEP_TYPES.find((t) => t.key === adding)?.description}</p>
      </section>

      <SubmitButton pendingLabel="Saving…" className="self-start">
        Save automation
      </SubmitButton>
    </form>
  );
}
