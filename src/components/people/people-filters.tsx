"use client";
import { SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Field, Input, Select, SubmitButton } from "@/components/ui/form";
import { Badge } from "@/components/ui/primitives";

type Values = Partial<Record<"q" | "status" | "tag" | "group" | "ministry" | "age" | "gender" | "dateField" | "field" | "value" | "from" | "to", string>>;
type CustomOption = { id: string; label: string; type: string; options: string[] };

/** Filter by one of the church's own fields: pick the field, then the answer. */
function CustomFieldFilter({ fields, field: initialField, value: initialValue }: { fields: CustomOption[]; field?: string; value?: string }) {
  const [fieldId, setFieldId] = useState(fields.some((f) => f.id === initialField) ? initialField! : "");
  const f = fields.find((x) => x.id === fieldId);
  const exact = !!initialValue && initialValue !== "*" && initialValue !== "-";
  const [mode, setMode] = useState(exact ? "=" : (initialValue ?? "*"));
  return (
    <>
      <Field label="Profile field">
        {(p) => (
          <Select {...p} name="field" value={fieldId} onChange={(e) => setFieldId(e.target.value)}>
            <option value="">Any</option>
            {fields.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {f && (f.type === "select" || f.type === "yes_no") && (
        <Field label={f.label}>
          {(p) => (
            <Select {...p} key={f.id} name="value" defaultValue={f.id === initialField ? initialValue : "*"}>
              <option value="*">Filled in</option>
              <option value="-">Blank</option>
              {f.type === "yes_no" ? (
                <>
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </>
              ) : (
                f.options.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))
              )}
            </Select>
          )}
        </Field>
      )}
      {f && f.type !== "select" && f.type !== "yes_no" && (
        <>
          <Field label={f.label}>
            {(p) => (
              <Select {...p} value={mode} onChange={(e) => setMode(e.target.value)} name={mode === "=" ? undefined : "value"}>
                <option value="*">Filled in</option>
                <option value="-">Blank</option>
                <option value="=">Is exactly…</option>
              </Select>
            )}
          </Field>
          {mode === "=" && (
            <Field label="Value">
              {(p) => (
                <Input
                  {...p}
                  key={f.id}
                  name="value"
                  required
                  type={f.type === "date" ? "date" : f.type === "number" ? "number" : "text"}
                  step={f.type === "number" ? "any" : undefined}
                  defaultValue={exact && f.id === initialField ? initialValue : ""}
                />
              )}
            </Field>
          )}
        </>
      )}
    </>
  );
}

/** The People list's extra filters: a plain GET form, so filtered lists can be bookmarked and shared. */
export function PeopleFilters({
  base,
  values,
  options,
  advanced,
  clearHref,
  matches,
}: {
  base: string;
  values: Values;
  options: { groups: { id: string; name: string }[]; ministries: string[]; tags: string[]; ageBands: { key: string; label: string }[]; fields?: CustomOption[] };
  advanced: boolean;
  clearHref: string;
  matches: number;
}) {
  return (
        <details className="mb-4 rounded-lg border border-sand-200 bg-surface" open={advanced}>
          <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-sm font-medium">
            <SlidersHorizontal className="size-4" /> More filters
            {advanced && <Badge tone="emerald">On</Badge>}
          </summary>
          <form method="get" action={base} className="grid gap-3 border-t border-sand-100 p-4 sm:grid-cols-3 lg:grid-cols-4" aria-label="More filters">
            {values.status && <input type="hidden" name="status" value={values.status} />}
            {values.q && <input type="hidden" name="q" value={values.q} />}
            <Field label="Group">
              {(p) => (
                <Select {...p} name="group" defaultValue={values.group ?? ""}>
                  <option value="">Any</option>
                  <option value="none">Not in any group</option>
                  {options.groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Ministry">
              {(p) => (
                <Select {...p} name="ministry" defaultValue={values.ministry ?? ""}>
                  <option value="">Any</option>
                  {options.ministries.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Tag">
              {(p) => (
                <Select {...p} name="tag" defaultValue={values.tag ?? ""}>
                  <option value="">Any</option>
                  {options.tags.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Age">
              {(p) => (
                <Select {...p} name="age" defaultValue={values.age ?? ""}>
                  <option value="">Any</option>
                  {options.ageBands.map((b) => (
                    <option key={b.key} value={b.key}>
                      {b.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Gender">
              {(p) => (
                <Select {...p} name="gender" defaultValue={values.gender ?? ""}>
                  <option value="">Any</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="unknown">Not recorded</option>
                </Select>
              )}
            </Field>
            <Field label="Date">
              {(p) => (
                <Select {...p} name="dateField" defaultValue={values.dateField ?? "first_visit"}>
                  <option value="first_visit">First visit</option>
                  <option value="joined">Became a member</option>
                </Select>
              )}
            </Field>
            <Field label="From">{(p) => <Input {...p} type="date" name="from" defaultValue={values.from ?? ""} />}</Field>
            <Field label="To">{(p) => <Input {...p} type="date" name="to" defaultValue={values.to ?? ""} />}</Field>
            {!!options.fields?.length && <CustomFieldFilter fields={options.fields} field={values.field} value={values.value} />}
            <div className="flex items-end gap-2 sm:col-span-3 lg:col-span-4">
              <SubmitButton size="sm">
                Show
              </SubmitButton>
              {advanced && (
                <Link href={clearHref} className="text-sm text-emerald-700 hover:underline">
                  Clear filters
                </Link>
              )}
              <span className="ml-auto text-[13px] text-sand-500">{matches.toLocaleString()} {matches === 1 ? "person matches" : "people match"}</span>
            </div>
          </form>
        </details>
  );
}
