"use client";
import { useState } from "react";
import { TASK_OUTCOMES, outcomeOf } from "@/lib/constants";
import { Checkbox, Field, Select, Textarea } from "@/components/ui/form";

const NEXT_OPTIONS = [
  { value: "1", label: "Tomorrow" },
  { value: "2", label: "In 2 days" },
  { value: "3", label: "In 3 days" },
  { value: "7", label: "In a week" },
  { value: "14", label: "In two weeks" },
  { value: "30", label: "In a month" },
];

/**
 * "What happened?" plus the note, journey move and next try. Picking an
 * outcome suggests the next step (no answer → try again tomorrow); the person
 * can change it.
 */
export function OutcomeFields({ personName, compact = false }: { personName: string; compact?: boolean }) {
  const [result, setResult] = useState("");
  const [next, setNext] = useState("");
  const chosen = outcomeOf(result);
  return (
    <>
      <Field label="What happened?">
        {(p) => (
          <Select
            {...p}
            name="result"
            required
            value={result}
            onChange={(e) => {
              setResult(e.target.value);
              const o = outcomeOf(e.target.value);
              setNext(o?.next ? String(o.next.days) : "");
            }}
          >
            <option value="" disabled>
              Choose an outcome
            </option>
            {TASK_OUTCOMES.map((o) => (
              <option key={o.key} value={o.key}>
                {o.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {chosen?.key === "wrong_number" && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
          We&apos;ll flag {personName}&apos;s number on their profile so the team can find a correct one.
        </p>
      )}
      <Field label="Notes" hint="A short note helps the next person who follows up." optional>
        {(p) => <Textarea {...p} name="outcome" rows={compact ? 2 : 3} placeholder={`e.g. Lovely chat with ${personName}, coming back Sunday`} />}
      </Field>
      {(!chosen || chosen.contact) && <Checkbox name="advance" defaultChecked={!compact} label="Move their journey to the next stage" />}
      <Field label={chosen && !chosen.contact ? "Try again" : "Schedule the next check-in"} optional>
        {(p) => (
          <Select {...p} name="nextInDays" value={next} onChange={(e) => setNext(e.target.value)}>
            <option value="">No further follow-up for now</option>
            {NEXT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
    </>
  );
}
