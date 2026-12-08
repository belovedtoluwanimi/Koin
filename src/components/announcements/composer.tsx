"use client";
import { ImagePlus, Megaphone, MessageCircle, Pin, Smartphone, Users, X } from "lucide-react";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { createAnnouncementAction, previewAnnouncementAction } from "@/app/w/[org]/(shell)/announcements/actions";
import { Checkbox, Field, FormMessage, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { RichText } from "./rich-text";

type Preview = Awaited<ReturnType<typeof previewAnnouncementAction>>;
type GroupOpt = { id: string; name: string; kind: string };

const MAX_IMAGE = 3 * 1024 * 1024;
const STATUSES = [
  ["member", "Members"],
  ["regular", "Regular attenders"],
  ["visitor", "Visitors"],
  ["inactive", "Inactive"],
] as const;

/** Writes an announcement for the team and (optionally) members on WhatsApp, with a live preview of both. */
export function AnnouncementComposer({
  slug,
  church,
  canWhatsApp,
  waConnected,
  groups,
  tags,
}: {
  slug: string;
  church: string;
  canWhatsApp: boolean;
  waConnected: boolean;
  groups: GroupOpt[];
  tags: string[];
}) {
  const [state, action] = useActionState(createAnnouncementAction.bind(null, slug), undefined);
  const form = useRef<HTMLFormElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [important, setImportant] = useState(false);
  const [team, setTeam] = useState("everyone");
  const [whatsapp, setWhatsapp] = useState(false);
  const [memberApp, setMemberApp] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [, startPreview] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const fe = state?.fieldErrors;

  const refresh = () => {
    if (!whatsapp) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!form.current) return;
      const fd = new FormData(form.current);
      fd.delete("image");
      startPreview(async () => setPreview(await previewAnnouncementAction(slug, fd)));
    }, 250);
  };
  useEffect(refresh, [whatsapp]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => void (image && URL.revokeObjectURL(image)), [image]);

  const pickImage = (f: File | undefined) => {
    setImageError(null);
    if (!f) return setImage(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(f.type)) return setImageError("Choose a JPG, PNG or WebP picture.");
    if (f.size > MAX_IMAGE) return setImageError("That picture is larger than 3 MB. Try a smaller version.");
    setImage(URL.createObjectURL(f));
  };
  const clearImage = () => {
    if (fileInput.current) fileInput.current.value = "";
    setImage(null);
  };

  const p = preview?.ok ? preview : null;
  const waText = [title && `*${title}*`, body, linkUrl && `${linkLabel || "More"}: ${linkUrl}`].filter(Boolean).join("\n\n");

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <form ref={form} action={action} onChange={refresh} className="flex flex-col gap-5">
        <FormMessage state={state} />
        <Field label="Title" error={fe?.title}>
          {(f) => <Input {...f} name="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required placeholder="Thanksgiving service this Sunday" />}
        </Field>
        <Field label="Message" error={fe?.body} hint="Tip: *bold* and _italic_ work, like on WhatsApp. Links become clickable.">
          {(f) => (
            <Textarea
              {...f}
              name="body"
              rows={7}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={3000}
              required
              placeholder={"Join us this Sunday at 9am for a special thanksgiving service.\n\nCome with your family and friends!"}
            />
          )}
        </Field>

        <div>
          <p className="mb-1.5 text-[13px] font-medium text-sand-700">
            Picture or flyer <span className="font-normal text-sand-400">optional</span>
          </p>
          {image ? (
            <div className="relative w-fit">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt="Selected picture" className="max-h-56 rounded-lg border border-sand-200" />
              <button type="button" onClick={clearImage} className="absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-ink/70 text-white" aria-label="Remove picture">
                <X className="size-4" />
              </button>
            </div>
          ) : (
            <label htmlFor="announcement-image" className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-sand-300 px-4 py-5 text-[14px] text-sand-600 hover:border-emerald-400 hover:bg-emerald-50/40">
              <ImagePlus className="size-5 text-emerald-700" />
              <span>
                Add a picture or flyer <span className="block text-[12px] text-sand-500">JPG or PNG, up to 3 MB. It&apos;s sent with the message on WhatsApp.</span>
              </span>
            </label>
          )}
          <input
            ref={fileInput}
            id="announcement-image"
            type="file"
            name="image"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Picture or flyer"
            className={image ? "hidden" : "sr-only"}
            onChange={(e) => pickImage(e.target.files?.[0])}
          />
          {imageError && <p className="mt-1 text-[13px] text-danger">{imageError}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
          <Field label="Button text" optional>
            {(f) => <Input {...f} name="linkLabel" value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} maxLength={40} placeholder="Register" />}
          </Field>
          <Field label="Button link" optional error={fe?.linkUrl}>
            {(f) => <Input {...f} name="linkUrl" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://…" inputMode="url" />}
          </Field>
        </div>

        <fieldset className="flex flex-col gap-3 rounded-lg border border-sand-200 p-4">
          <legend className="flex items-center gap-2 px-1 text-[13px] font-semibold">
            <Users className="size-4 text-emerald-700" /> Your KOIN team
          </legend>
          <Field label="Who on the team should see it?" error={fe?.teamAudience}>
            {(f) => (
              <Select {...f} name="teamAudience" value={team} onChange={(e) => setTeam(e.target.value)}>
                <option value="everyone">Everyone on the team</option>
                <option value="leaders">Leaders only (pastors, follow-up leaders, superintendents, coordinators)</option>
                <option value="none">No one on the team (members only)</option>
              </Select>
            )}
          </Field>
          <Checkbox name="important" checked={important} onChange={(e) => setImportant(e.target.checked)} label="Mark as important" description="Highlighted, and the notification starts with “Important”." />
          <Checkbox name="pinned" label="Pin to the top" description="Stays first on the Announcements page until you unpin it." />
        </fieldset>

        <fieldset className="flex flex-col gap-3 rounded-lg border border-sand-200 p-4">
          <legend className="flex items-center gap-2 px-1 text-[13px] font-semibold">
            <Smartphone className="size-4 text-emerald-700" /> Member app
          </legend>
          <Checkbox
            name="memberApp"
            checked={memberApp || whatsapp}
            disabled={whatsapp}
            onChange={(e) => setMemberApp(e.target.checked)}
            label="Show it in the member app"
            description={whatsapp ? "Anything sent to members on WhatsApp shows in the member app too." : "Members see it under News when they sign in."}
          />
        </fieldset>

        {canWhatsApp && (
          <fieldset className="flex flex-col gap-3 rounded-lg border border-sand-200 p-4">
            <legend className="flex items-center gap-2 px-1 text-[13px] font-semibold">
              <MessageCircle className="size-4 text-emerald-700" /> Members on WhatsApp
            </legend>
            <Checkbox
              name="whatsapp"
              checked={whatsapp}
              onChange={(e) => setWhatsapp(e.target.checked)}
              label="Also send it to members on WhatsApp"
              description={
                waConnected
                  ? "Sent automatically from your church's WhatsApp Business number, with the picture."
                  : "WhatsApp Business isn't connected, so you'll get a list: tap each name to send from your phone. The link in the message shows the picture."
              }
            />
            {whatsapp && (
              <>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Who should receive it">
                  {STATUSES.map(([v, l]) => (
                    <label
                      key={v}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-sand-200 px-3 py-1.5 text-[13px] has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50 has-[:checked]:text-emerald-700"
                    >
                      <input type="checkbox" name="status" value={v} defaultChecked={v === "member" || v === "regular"} className="accent-emerald-600" />
                      {l}
                    </label>
                  ))}
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Only this group" optional hint="A Sunday school class, house fellowship or other group.">
                    {(f) => (
                      <Select {...f} name="groupId" defaultValue="">
                        <option value="">Everyone above</option>
                        {(["sunday_school", "house_fellowship", "small_group"] as const).map((k) => {
                          const list = groups.filter((g) => g.kind === k);
                          if (!list.length) return null;
                          return (
                            <optgroup key={k} label={k === "sunday_school" ? "Sunday school" : k === "house_fellowship" ? "House fellowships" : "Other groups"}>
                              {list.map((g) => (
                                <option key={g.id} value={g.id}>
                                  {g.name}
                                </option>
                              ))}
                            </optgroup>
                          );
                        })}
                      </Select>
                    )}
                  </Field>
                  <Field label="Only people tagged" optional>
                    {(f) => (
                      <Select {...f} name="tag" defaultValue="">
                        <option value="">Any tag</option>
                        {tags.map((t) => (
                          <option key={t}>{t}</option>
                        ))}
                      </Select>
                    )}
                  </Field>
                </div>
                <p className="rounded-md bg-sand-50 px-3 py-2 text-[13px] text-sand-700" aria-live="polite" data-testid="recipients">
                  {p
                    ? p.tooMany
                      ? "That's more than 2,000 people. Narrow it down with a group or tag."
                      : `${p.reachable} of ${p.matched} ${p.matched === 1 ? "person has" : "people have"} a WhatsApp number, agreed to messages and will get it${p.sample.length ? ` (${p.sample.join(", ")}${p.reachable > p.sample.length ? "…" : ""})` : ""}.${p.bySms ? ` ${p.bySms} of them by SMS, as they only agreed to SMS.` : ""}${p.noConsent ? ` ${p.noConsent} left out because they haven't agreed to WhatsApp messages or replied STOP.` : ""}`
                    : "Counting…"}
                </p>
              </>
            )}
          </fieldset>
        )}

        <SubmitButton size="lg" pendingLabel={whatsapp ? "Posting and sending…" : "Posting…"}>
          <Megaphone /> {whatsapp ? (team === "none" ? "Send to members" : "Post and send to members") : "Post announcement"}
        </SubmitButton>
      </form>

      <aside className="flex flex-col gap-5 lg:sticky lg:top-6 lg:self-start" aria-label="Preview">
        {team !== "none" && (
          <div>
            <p className="mb-2 text-[12px] font-semibold tracking-wide text-sand-500 uppercase">In KOIN</p>
            <div className={cn("overflow-hidden rounded-xl border bg-surface shadow-card", important ? "border-amber-300" : "border-sand-200")}>
              {image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} alt="" className="max-h-64 w-full object-cover" />
              )}
              <div className="p-4">
                <div className="flex flex-wrap gap-1.5">
                  {important && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Important</span>}
                </div>
                <p className="mt-1 text-[16px] font-semibold">{title || "Your title"}</p>
                <RichText text={body || "Your message appears here."} className="mt-1.5 text-[14px] text-sand-700" />
                {linkUrl && <span className="mt-3 inline-block rounded-md bg-emerald-600 px-3 py-1.5 text-[13px] font-medium text-white">{linkLabel || "Open link"}</span>}
              </div>
            </div>
          </div>
        )}
        {whatsapp && (
          <div>
            <p className="mb-2 text-[12px] font-semibold tracking-wide text-sand-500 uppercase">On WhatsApp</p>
            <div className="rounded-xl bg-[#efeae2] p-3 dark:bg-[#0b141a]">
              <div className="ml-auto max-w-[300px] overflow-hidden rounded-lg rounded-tr-none bg-[#d9fdd3] text-[14px] text-[#111b21] shadow-sm dark:bg-[#005c4b] dark:text-[#e9edef]">
                {image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={image} alt="" className="max-h-60 w-full object-cover p-1 pb-0" />
                )}
                <div className="px-2.5 pt-1.5 pb-1">
                  <RichText text={waText || "Your message"} className="[&_a]:text-[#027eb5]" />
                  <p className="mt-1 text-right text-[11px] opacity-60">from {church}</p>
                </div>
              </div>
            </div>
          </div>
        )}
        <p className="flex items-start gap-2 text-[12px] text-sand-500">
          <Pin className="mt-0.5 size-3.5 shrink-0" /> Announcements sent to members also get a page on your church&apos;s public site, so the picture opens for anyone who taps the link.
        </p>
      </aside>
    </div>
  );
}
