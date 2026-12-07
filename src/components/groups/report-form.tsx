"use client";
import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { submitReportAction } from "@/app/w/[org]/(shell)/groups/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, SubmitButton, Textarea } from "@/components/ui/form";
import { withToast } from "@/components/ui/toast";
import type { ActionState } from "@/components/ui/form";

type Values = {
  met: boolean;
  present: string[];
  visitors: { name: string; phone: string }[];
  testimonies: string;
  prayerPoints: string;
  offering: string;
  notes: string;
  needsAttention: string;
};

/**
 * The leader's weekly report, on one phone screen. Everything typed is kept on
 * the phone (localStorage) until the report is sent, so a dropped connection
 * or a closed tab loses nothing.
 */
export function ReportForm({
  slug,
  groupId,
  meetingDate,
  today,
  members,
  initial,
  alreadySent,
  existingVisitors,
}: {
  slug: string;
  groupId: string;
  meetingDate: string;
  today: string;
  members: { id: string; name: string }[];
  initial: Values;
  alreadySent: boolean;
  existingVisitors: string[];
}) {
  const router = useRouter();
  const key = `koin:group-report:${groupId}:${meetingDate}`;
  const [v, setV] = useState<Values>(initial);
  const [restored, setRestored] = useState(false);
  const [state, action] = useActionState(
    withToast(async (s: ActionState, fd: FormData) => {
      const r = await submitReportAction(slug, groupId, s, fd);
      if (r?.ok) {
        localStorage.removeItem(key);
        setV((cur) => ({ ...cur, visitors: [] }));
      }
      return r;
    }),
    undefined,
  );

  // Bring back an unsent draft for this meeting.
  useEffect(() => {
    const saved = localStorage.getItem(key);
    if (!saved) return;
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the browser's saved draft once on load
      setV({ ...initial, ...(JSON.parse(saved) as Partial<Values>) });
      setRestored(true);
    } catch {
      localStorage.removeItem(key);
    }
    // Only when the meeting changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const update = (patch: Partial<Values>) =>
    setV((cur) => {
      const next = { ...cur, ...patch };
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Storage full or blocked: the form still works, just without the safety net.
      }
      return next;
    });

  const all = members.length > 0 && v.present.length === members.length;
  return (
    <form action={action} className="flex flex-col gap-5">
      <FormMessage state={state} />
      {restored && !state?.ok && <p className="rounded-lg bg-info-soft px-3 py-2 text-[13px] text-info">We kept what you typed last time. It hasn&apos;t been sent yet.</p>}
      {alreadySent && !restored && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800">This report has been sent. Change anything and send it again to update it.</p>}

      <Field label="Meeting date">
        {(p) => (
          <Input
            {...p}
            type="date"
            name="meetingDate"
            value={meetingDate}
            max={today}
            onChange={(e) => e.target.value && router.push(`/w/${slug}/groups/${groupId}/report?date=${e.target.value}`)}
            required
          />
        )}
      </Field>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium">Did you meet?</legend>
        <div className="grid grid-cols-2 gap-2">
          {[
            { value: "yes", label: "Yes, we met" },
            { value: "no", label: "No meeting" },
          ].map((o) => (
            <label key={o.value} className="flex h-11 cursor-pointer items-center gap-2 rounded-md border border-sand-200 px-3 text-sm has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50">
              <input type="radio" name="met" value={o.value} checked={(o.value === "yes") === v.met} onChange={() => update({ met: o.value === "yes" })} className="accent-emerald-600" />
              {o.label}
            </label>
          ))}
        </div>
      </fieldset>

      {v.met ? (
        <>
          <fieldset>
            <div className="mb-1.5 flex items-center justify-between">
              <legend className="text-sm font-medium">
                Who came? <span className="font-normal text-sand-500">({v.present.length} of {members.length})</span>
              </legend>
              {members.length > 0 && (
                <button type="button" className="text-[13px] font-medium text-emerald-700" onClick={() => update({ present: all ? [] : members.map((m) => m.id) })}>
                  {all ? "Clear" : "Everyone"}
                </button>
              )}
            </div>
            {members.length === 0 ? (
              <p className="text-[13px] text-sand-500">No members yet. Your coordinator adds members to the group.</p>
            ) : (
              <ul className="grid gap-1.5 sm:grid-cols-2">
                {members.map((m) => (
                  <li key={m.id}>
                    <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-sand-200 px-3 py-2 text-sm has-[:checked]:border-emerald-500 has-[:checked]:bg-emerald-50">
                      <input
                        type="checkbox"
                        name="present"
                        value={m.id}
                        checked={v.present.includes(m.id)}
                        onChange={(e) => update({ present: e.target.checked ? [...v.present, m.id] : v.present.filter((x) => x !== m.id) })}
                        className="size-[18px] accent-emerald-600"
                      />
                      {m.name}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </fieldset>

          <fieldset>
            <legend className="mb-1 text-sm font-medium">Visitors</legend>
            <p className="mb-2 text-[13px] text-sand-500">Each visitor goes to the follow-up team, who will welcome them.</p>
            {existingVisitors.length > 0 && <p className="mb-2 text-[13px] text-sand-600">Already added: {existingVisitors.join(", ")}</p>}
            <div className="flex flex-col gap-2">
              {v.visitors.map((row, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                  <Input
                    name="visitorName"
                    aria-label={`Visitor ${i + 1} name`}
                    placeholder="Full name"
                    value={row.name}
                    onChange={(e) => update({ visitors: v.visitors.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
                  />
                  <Input
                    name="visitorPhone"
                    type="tel"
                    aria-label={`Visitor ${i + 1} phone`}
                    placeholder="Phone"
                    value={row.phone}
                    onChange={(e) => update({ visitors: v.visitors.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)) })}
                  />
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove visitor ${i + 1}`} onClick={() => update({ visitors: v.visitors.filter((_, j) => j !== i) })}>
                    <Trash2 />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="secondary" size="sm" className="self-start" onClick={() => update({ visitors: [...v.visitors, { name: "", phone: "" }] })}>
                <Plus /> Add a visitor
              </Button>
            </div>
          </fieldset>

          <Field label="Testimonies" optional>
            {(p) => <Textarea {...p} name="testimonies" rows={3} value={v.testimonies} onChange={(e) => update({ testimonies: e.target.value })} />}
          </Field>
          <Field label="Prayer points" optional>
            {(p) => <Textarea {...p} name="prayerPoints" rows={3} value={v.prayerPoints} onChange={(e) => update({ prayerPoints: e.target.value })} />}
          </Field>
          <Field label="Offering (₦)" hint="If you took one. Finance confirms it when it's handed in." optional>
            {(p) => <Input {...p} name="offering" inputMode="decimal" placeholder="e.g. 15000" value={v.offering} onChange={(e) => update({ offering: e.target.value })} />}
          </Field>
        </>
      ) : (
        <>
          {/* Keep the hidden fields empty when there was no meeting. */}
          <Field label="Prayer points" optional>
            {(p) => <Textarea {...p} name="prayerPoints" rows={2} value={v.prayerPoints} onChange={(e) => update({ prayerPoints: e.target.value })} />}
          </Field>
        </>
      )}

      <Field label={v.met ? "Other notes" : "Why didn't you meet?"} optional={v.met}>
        {(p) => <Textarea {...p} name="notes" rows={2} required={!v.met} value={v.notes} onChange={(e) => update({ notes: e.target.value })} />}
      </Field>
      <Field label="Anything your coordinator should know?" hint="For example someone sick, bereaved or in need. Your coordinator is told straight away." optional>
        {(p) => <Textarea {...p} name="needsAttention" rows={2} value={v.needsAttention} onChange={(e) => update({ needsAttention: e.target.value })} />}
      </Field>

      <SubmitButton pendingLabel="Sending…" className="h-12 text-base">
        {alreadySent ? "Update report" : "Send report"}
      </SubmitButton>
    </form>
  );
}
