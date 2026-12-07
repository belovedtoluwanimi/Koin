"use client";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useActionState, useState } from "react";
import { savePathwayAction } from "@/app/w/[org]/(shell)/discipleship/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, SubmitButton, Textarea } from "@/components/ui/form";

type Step = { key: string; id?: string; title: string; resourceUrl?: string | null; description?: string | null };

export function PathwayEditor({
  slug,
  id,
  defaults,
}: {
  slug: string;
  id: string | null;
  defaults?: { name: string; description: string | null; steps: { id: string; title: string; resourceUrl: string | null; description: string | null }[] };
}) {
  const [state, action] = useActionState(savePathwayAction.bind(null, slug, id), undefined);
  const [steps, setSteps] = useState<Step[]>(
    defaults?.steps.length ? defaults.steps.map((s) => ({ ...s, key: s.id })) : [{ key: "a", title: "" }, { key: "b", title: "" }, { key: "c", title: "" }],
  );
  const move = (i: number, d: number) =>
    setSteps((s) => {
      const n = [...s];
      const [x] = n.splice(i, 1);
      n.splice(i + d, 0, x!);
      return n;
    });
  return (
    <form action={action} className="flex flex-col gap-5">
      <FormMessage state={state} />
      <Field label="Pathway name" error={state?.fieldErrors?.name}>
        {(p) => <Input {...p} name="name" defaultValue={defaults?.name} required placeholder="Foundations" />}
      </Field>
      <Field label="Description" optional>
        {(p) => <Textarea {...p} name="description" defaultValue={defaults?.description ?? ""} rows={2} />}
      </Field>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-[13px] font-medium text-sand-700">Steps</legend>
        {steps.map((s, i) => (
          <div key={s.key} className="rounded-lg border border-sand-200 p-3">
            <input type="hidden" name="stepId" value={s.id ?? ""} />
            <div className="flex items-start gap-2">
              <span className="mt-2.5 w-6 shrink-0 text-center text-xs font-semibold text-sand-400 tabular">{i + 1}</span>
              <div className="flex flex-1 flex-col gap-2">
                <Input name="stepTitle" defaultValue={s.title} placeholder={`Week ${i + 1}: e.g. Prayer`} aria-label={`Step ${i + 1} title`} />
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input name="stepUrl" defaultValue={s.resourceUrl ?? ""} placeholder="Resource link (optional)" aria-label={`Step ${i + 1} resource link`} type="url" />
                  <Input name="stepDescription" defaultValue={s.description ?? ""} placeholder="Assignment or notes (optional)" aria-label={`Step ${i + 1} notes`} />
                </div>
              </div>
              <div className="flex flex-col">
                <Button size="icon-sm" variant="ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                  <ArrowUp />
                </Button>
                <Button size="icon-sm" variant="ghost" disabled={i === steps.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
                  <ArrowDown />
                </Button>
                <Button size="icon-sm" variant="ghost" disabled={steps.length === 1} onClick={() => setSteps((x) => x.filter((_, j) => j !== i))} aria-label="Remove step">
                  <Trash2 />
                </Button>
              </div>
            </div>
          </div>
        ))}
        <Button variant="secondary" className="self-start" onClick={() => setSteps((s) => [...s, { key: crypto.randomUUID(), title: "" }])}>
          <Plus /> Add step
        </Button>
      </fieldset>
      {id && <p className="text-[13px] text-sand-500">Removing a step takes it off the pathway for everyone. Records of who completed it are kept, and progress is counted on the remaining steps.</p>}
      <div>
        <SubmitButton pendingLabel="Saving…">{id ? "Save pathway" : "Create pathway"}</SubmitButton>
      </div>
    </form>
  );
}
