"use client";
import { ArrowDown, ArrowUp, ImageUp, Plus, Trash2 } from "lucide-react";
import { useActionState, useState } from "react";
import {
  automationAction,
  logoAction,
  ministriesAction,
  profileAction,
  settingsAction,
  scriptsAction,
  stagesAction,
} from "@/app/w/[org]/(shell)/admin/actions";
import { KoinMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton, Switch, Textarea, type ActionState } from "@/components/ui/form";
import { CONTACT_METHODS, label, STAGE_MILESTONE_LABELS, STAGE_MILESTONES, type StageMilestone } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { ActionForm, Hidden } from "./kit";

type Action = (s: ActionState, fd: FormData) => Promise<ActionState>;

export type OrgProfile = {
  name: string;
  description: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  timezone: string;
  phone: string | null;
  email: string | null;
  website: string | null;
  size: string | null;
  churchType: string | null;
  socialLinks: Record<string, string>;
};

export const CHURCH_SIZES = ["Under 100", "100–300", "300–1,000", "1,000–5,000", "5,000+"];
export const CHURCH_TYPES = ["Non-denominational", "Pentecostal", "Anglican", "Baptist", "Methodist", "Catholic", "Presbyterian", "Evangelical", "Church network", "Other"];

export function TimezoneSelect({ name = "timezone", defaultValue }: { name?: string; defaultValue: string }) {
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [defaultValue];
  return (
    <Field label="Time zone" hint="Used for greetings, due dates and reminders.">
      {(p) => (
        <Select {...p} name={name} defaultValue={defaultValue}>
          {zones.map((z) => (
            <option key={z} value={z}>
              {z.replace(/_/g, " ")}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

/** Contact & location fields — shared by settings and the setup wizard. */
export function ProfileFields({ org, state, social = true }: { org: OrgProfile; state: ActionState; social?: boolean }) {
  const fe = state?.fieldErrors;
  return (
    <>
      <Field label="Church name" error={fe?.name}>
        {(p) => <Input {...p} name="name" defaultValue={org.name} required maxLength={100} />}
      </Field>
      <Field label="About your church" optional hint="A sentence or two. Shown on your public connect card.">
        {(p) => <Textarea {...p} name="description" defaultValue={org.description ?? ""} maxLength={1000} rows={3} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Address" optional>
          {(p) => <Input {...p} name="address" defaultValue={org.address ?? ""} autoComplete="street-address" />}
        </Field>
        <Field label="City" optional>
          {(p) => <Input {...p} name="city" defaultValue={org.city ?? ""} autoComplete="address-level2" />}
        </Field>
        <Field label="Country" optional>
          {(p) => <Input {...p} name="country" defaultValue={org.country ?? ""} autoComplete="country-name" />}
        </Field>
        <TimezoneSelect defaultValue={org.timezone} />
        <Field label="Phone" optional>
          {(p) => <Input {...p} name="phone" type="tel" defaultValue={org.phone ?? ""} autoComplete="tel" />}
        </Field>
        <Field label="Email" optional error={fe?.email}>
          {(p) => <Input {...p} name="email" type="email" defaultValue={org.email ?? ""} />}
        </Field>
        <Field label="Website" optional error={fe?.website} className="sm:col-span-2">
          {(p) => <Input {...p} name="website" type="url" defaultValue={org.website ?? ""} placeholder="https://" />}
        </Field>
      </div>
      {social && (
        <div className="grid gap-4 sm:grid-cols-2">
          {(["instagram", "facebook", "youtube", "x"] as const).map((k) => (
            <Field key={k} label={k === "x" ? "X (Twitter)" : k[0]!.toUpperCase() + k.slice(1)} optional>
              {(p) => <Input {...p} name={`social_${k}`} type="url" defaultValue={org.socialLinks[k] ?? ""} placeholder="https://" />}
            </Field>
          ))}
        </div>
      )}
    </>
  );
}

export function SizeTypeFields({ org }: { org: Pick<OrgProfile, "size" | "churchType"> }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Church size" hint="Weekly attendance, roughly.">
        {(p) => (
          <Select {...p} name="size" defaultValue={org.size ?? ""}>
            <option value="">Choose…</option>
            {CHURCH_SIZES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Church type">
        {(p) => (
          <Select {...p} name="churchType" defaultValue={org.churchType ?? ""}>
            <option value="">Choose…</option>
            {CHURCH_TYPES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        )}
      </Field>
    </div>
  );
}

export function OrgProfileForm({ slug, org }: { slug: string; org: OrgProfile }) {
  return (
    <ActionForm action={profileAction} values={{ slug }} submit="Save profile">
      {(state) => (
        <>
          <ProfileFields org={org} state={state} />
          <SizeTypeFields org={org} />
        </>
      )}
    </ActionForm>
  );
}

export function LogoForm({ slug, logoUrl, action = logoAction, compact }: { slug: string; logoUrl: string | null; action?: Action; compact?: boolean }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [state, formAction] = useActionState(async (prev: ActionState, fd: FormData) => {
    const res = await action(prev, fd);
    // Saved: show the stored logo (the file input has been cleared).
    if (res?.ok) setPreview(null);
    return res;
  }, undefined);
  const [prepError, setPrepError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const shown = preview ?? logoUrl;
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <Hidden values={{ slug }} />
      <FormMessage state={state} />
      <div className="flex items-center gap-5">
        <div className={cn("grid shrink-0 place-items-center overflow-hidden rounded-xl border border-sand-200 bg-sand-50", compact ? "size-20" : "size-24")}>
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shown} alt="Church logo preview" className="size-full object-cover" />
          ) : (
            <KoinMark className="size-8 text-sand-300" />
          )}
        </div>
        <div className="flex flex-col gap-2">
          <label className="inline-flex h-10 w-fit cursor-pointer items-center gap-2 rounded-md border border-sand-200 bg-surface px-4 text-sm font-medium shadow-card hover:bg-sand-100 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-emerald-500">
            <ImageUp className="size-4" /> Choose image
            <input
              type="file"
              name="logo"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              onChange={async (e) => {
                const input = e.currentTarget;
                const f = input.files?.[0];
                setPrepError(null);
                if (!f) return setPreview(null);
                setPreparing(true);
                try {
                  // Phone photos are often several MB; shrink in the browser so the upload is small and fast.
                  const small = await compressImage(f);
                  const dt = new DataTransfer();
                  dt.items.add(small);
                  input.files = dt.files;
                  setPreview(URL.createObjectURL(small));
                } catch {
                  input.value = "";
                  setPreview(null);
                  setPrepError("We couldn't read that image. Try a PNG or JPEG photo.");
                } finally {
                  setPreparing(false);
                }
              }}
            />
          </label>
          <p className="text-[12px] text-sand-500">PNG, JPEG or WebP. Large photos are resized for you. Square works best.</p>
          {prepError && <p className="text-[12px] text-danger">{prepError}</p>}
        </div>
      </div>
      <div className="flex gap-2">
        <SubmitButton disabled={!preview || preparing} pendingLabel="Uploading…">
          Upload logo
        </SubmitButton>
        {logoUrl && !compact && (
          <Button type="submit" variant="ghost" name="remove" value="1">
            Remove
          </Button>
        )}
      </div>
    </form>
  );
}

export function SettingsForm({
  slug,
  settings,
}: {
  slug: string;
  settings: { followUpDueHours: number; escalateAfterHours: number; absenceThresholdWeeks: number; discipleshipStallDays: number; publicFormsEnabled: boolean };
}) {
  const [publicForms, setPublicForms] = useState(settings.publicFormsEnabled);
  return (
    <ActionForm action={settingsAction} values={{ slug }} submit="Save settings">
      {(state) => (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Contact visitors within" hint="hours" error={state?.fieldErrors?.followUpDueHours}>
              {(p) => <Input {...p} name="followUpDueHours" type="number" min={1} max={336} defaultValue={settings.followUpDueHours} />}
            </Field>
            <Field label="Tell follow-up leaders when a follow-up is late by" hint="hours past its due time" error={state?.fieldErrors?.escalateAfterHours}>
              {(p) => <Input {...p} name="escalateAfterHours" type="number" min={1} max={336} defaultValue={settings.escalateAfterHours} />}
            </Field>
            <Field label="Gently flag absence after" hint="weeks without attending" error={state?.fieldErrors?.absenceThresholdWeeks}>
              {(p) => <Input {...p} name="absenceThresholdWeeks" type="number" min={1} max={26} defaultValue={settings.absenceThresholdWeeks} />}
            </Field>
            <Field label="Suggest a mentor check-in after" hint="days without discipleship progress" error={state?.fieldErrors?.discipleshipStallDays}>
              {(p) => <Input {...p} name="discipleshipStallDays" type="number" min={3} max={180} defaultValue={settings.discipleshipStallDays} />}
            </Field>
          </div>
          <label className="flex items-center justify-between gap-4 rounded-md border border-sand-200 px-4 py-3">
            <span>
              <span className="block text-sm font-medium">Public connect & prayer forms</span>
              <span className="block text-[13px] text-sand-500">When off, your public links show a friendly “not available” message.</span>
            </span>
            <Switch checked={publicForms} onCheckedChange={setPublicForms} aria-label="Public forms enabled" />
            <input type="hidden" name="publicFormsEnabled" value={publicForms ? "on" : ""} />
          </label>
        </>
      )}
    </ActionForm>
  );
}

export function MinistriesForm({ slug, selected, options, action = ministriesAction, submit = "Save ministries" }: { slug: string; selected: string[]; options: string[]; action?: Action; submit?: string }) {
  const all = [...new Set([...options, ...selected])];
  return (
    <ActionForm action={action} values={{ slug }} submit={submit}>
      <fieldset>
        <legend className="sr-only">Ministries</legend>
        <div className="flex flex-wrap gap-2">
          {all.map((m) => (
            <label
              key={m}
              className="cursor-pointer rounded-full border border-sand-200 bg-surface px-3.5 py-2 text-sm text-sand-700 transition-colors hover:border-sand-300 has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50 has-[:checked]:text-emerald-800 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-emerald-500"
            >
              <input type="checkbox" name="ministries" value={m} defaultChecked={selected.includes(m)} className="sr-only" />
              {m}
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Add others" optional hint="Separate with commas, e.g. Ushers, Sign language">
        {(p) => <Input {...p} name="custom" maxLength={300} />}
      </Field>
    </ActionForm>
  );
}

export function StagesEditor({
  slug,
  stages,
  action = stagesAction,
  submit = "Save journey",
  children,
}: {
  slug: string;
  stages: { id: string; name: string; milestone: StageMilestone | null }[];
  action?: Action;
  submit?: string;
  children?: React.ReactNode;
}) {
  const toRows = () => stages.map((s) => ({ key: s.id, id: s.id, name: s.name, milestone: s.milestone ?? "" }));
  const [rows, setRows] = useState(toRows);
  // After saving, adopt the server's stages — new ones now have ids, so
  // saving again updates them instead of creating duplicates.
  const saved = stages.map((s) => `${s.id}:${s.name}:${s.milestone ?? ""}`).join("|");
  const [synced, setSynced] = useState(saved);
  if (saved !== synced) {
    setSynced(saved);
    setRows(toRows());
  }
  // Each milestone marks one stage: choosing it here takes it off any other stage.
  const setMilestone = (i: number, m: string) => setRows(rows.map((x, j) => (j === i ? { ...x, milestone: m } : m && x.milestone === m ? { ...x, milestone: "" } : x)));
  const move = (i: number, d: number) => {
    const next = [...rows];
    const [r] = next.splice(i, 1);
    next.splice(i + d, 0, r!);
    setRows(next);
  };
  return (
    <ActionForm action={action} values={{ slug }} submit={submit}>
      <ol className="flex flex-col gap-2">
        {rows.map((r, i) => (
          <li key={r.key} className="flex items-center gap-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-emerald-50 text-xs font-semibold text-emerald-700">{i + 1}</span>
            <input type="hidden" name="stageId" value={r.id} />
            <Input
              name="stageName"
              value={r.name}
              onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
              aria-label={`Stage ${i + 1} name`}
              maxLength={60}
              required
            />
            <Select
              name="stageMilestone"
              value={i === rows.length - 1 ? "" : r.milestone}
              onChange={(e) => setMilestone(i, e.target.value)}
              disabled={i === rows.length - 1}
              aria-label={`What reaching stage ${i + 1} means`}
              className="w-40 shrink-0 max-sm:w-28"
            >
              <option value="">{i === rows.length - 1 ? "Completes journey" : "Counts as…"}</option>
              {STAGE_MILESTONES.map((m) => (
                <option key={m} value={m}>
                  {STAGE_MILESTONE_LABELS[m]}
                </option>
              ))}
            </Select>
            <Button variant="ghost" size="icon-sm" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
              <ArrowUp />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="Move down" disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
              <ArrowDown />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label={`Remove ${r.name || "stage"}`} disabled={rows.length <= 2} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
              <Trash2 />
            </Button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" size="sm" onClick={() => setRows([...rows, { key: `new-${Date.now()}`, id: "", name: "", milestone: "" }])} disabled={rows.length >= 15}>
          <Plus /> Add stage
        </Button>
        <span className="text-[12px] text-sand-500">
          The last stage completes the journey and marks the person as a member. &ldquo;Counts as&rdquo; tells reports which stage means first contact, came back and connected.
        </span>
      </div>
      {children}
    </ActionForm>
  );
}

export type AutomationConfig = {
  isEnabled: boolean;
  roleKey: string;
  templateKey: string;
  taskTitle: string;
  taskMethod: string;
  dueInHours: number;
  notify: boolean;
};

export function AutomationForm({
  slug,
  config,
  templates,
  roles,
}: {
  slug: string;
  config: AutomationConfig;
  templates: { key: string; name: string }[];
  roles: { key: string; name: string }[];
}) {
  const [enabled, setEnabled] = useState(config.isEnabled);
  return (
    <ActionForm action={automationAction} values={{ slug }} submit="Save automation">
      {(state) => (
        <>
          <label className="flex items-center justify-between gap-4 rounded-md border border-sand-200 px-4 py-3">
            <span>
              <span className="block text-sm font-medium">When a new visitor is recorded</span>
              <span className="block text-[13px] text-sand-500">From a connect card, QR code or your team. Runs instantly.</span>
            </span>
            <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Automation enabled" />
            <input type="hidden" name="isEnabled" value={enabled ? "on" : ""} />
          </label>
          <ol className={cn("flex flex-col gap-4 border-l-2 border-emerald-100 pl-5 transition-opacity", !enabled && "opacity-50")}>
            <li>
              <Field label="1. Assign a follow-up officer (taking turns)" hint="Rotates fairly between everyone with this role.">
                {(p) => (
                  <Select {...p} name="roleKey" defaultValue={config.roleKey}>
                    <option value="">Don&apos;t assign automatically</option>
                    {roles.map((r) => (
                      <option key={r.key} value={r.key}>
                        {r.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </li>
            <li>
              <Field label="2. Send a welcome message" hint="Only if they asked to be contacted. Recorded as “Not sent” until WhatsApp is connected.">
                {(p) => (
                  <Select {...p} name="templateKey" defaultValue={config.templateKey}>
                    <option value="">Don&apos;t send a message</option>
                    {templates.map((t) => (
                      <option key={t.key} value={t.key}>
                        {t.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </li>
            <li className="grid gap-4 sm:grid-cols-[1fr_160px_120px]">
              <Field label="3. Create a follow-up task" hint="Leave blank to skip.">
                {(p) => <Input {...p} name="taskTitle" defaultValue={config.taskTitle} maxLength={120} />}
              </Field>
              <Field label="Method">
                {(p) => (
                  <Select {...p} name="taskMethod" defaultValue={config.taskMethod}>
                    {CONTACT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {label(m)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Due in (hours)" error={state?.fieldErrors?.dueInHours}>
                {(p) => <Input {...p} name="dueInHours" type="number" min={1} max={720} defaultValue={config.dueInHours} />}
              </Field>
            </li>
            <li>
              <Checkbox name="notify" defaultChecked={config.notify} label="4. Notify the assigned officer" description="In-app, plus email if they've turned it on." />
            </li>
          </ol>
        </>
      )}
    </ActionForm>
  );
}

/** Resizes an image to fit 512×512 and re-encodes it (WebP, falling back to JPEG) under ~450 KB. */
async function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) throw new Error("not an image");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const [type, ext] of [["image/webp", "webp"], ["image/jpeg", "jpg"]] as const) {
    for (const quality of [0.9, 0.8, 0.65, 0.5]) {
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, quality));
      if (blob && blob.type === type && blob.size <= 450 * 1024) return new File([blob], `logo.${ext}`, { type });
    }
  }
  throw new Error("could not compress");
}

/** What to say at each journey stage. Shown on the call list; {{first_name}} becomes their name. */
export function ScriptsForm({ slug, stages }: { slug: string; stages: { id: string; name: string; script: string | null; isFinal: boolean }[] }) {
  return (
    <ActionForm action={scriptsAction} values={{ slug }} submit="Save call scripts">
      {stages
        .filter((s) => !s.isFinal)
        .map((s) => (
          <div key={s.id}>
            <input type="hidden" name="stageId" value={s.id} />
            <Field label={`Script for “${s.name}”`} optional>
              {(p) => (
                <Textarea
                  {...p}
                  name="script"
                  rows={3}
                  maxLength={2000}
                  defaultValue={s.script ?? ""}
                  placeholder="e.g. Hello {{first_name}}, this is … from church. Thank you for visiting on Sunday! How did you find it?"
                />
              )}
            </Field>
          </div>
        ))}
    </ActionForm>
  );
}
