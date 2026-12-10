"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/ui/form";
import { getT } from "@/i18n/server";
import type { T } from "@/i18n/t";
import { act, bool, str } from "@/server/action";
import { clientInfo } from "@/server/auth/session";
import { systemCtx } from "@/server/authz/context";
import { runInTenant } from "@/server/db";
import { NotFoundError, ValidationError } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { publicRegistrationInput, registerPublic } from "@/server/services/events";
import { recordConnectCard } from "@/server/services/followup";
import { findPublicOrganization } from "@/server/services/organizations";
import { phoneSchema } from "@/server/services/people";
import { createPrayer } from "@/server/services/prayer";
import * as serving from "@/server/services/serving";
import * as checkin from "@/server/services/checkin";

const MIN_FILL_MS = 3000;

/** The demo church's public pages can be looked at, but nothing sent from them is saved. */
function notDemo(org: { isDemo: boolean }, t: T) {
  if (org.isDemo) throw new ValidationError(t("common.demo"));
}

/**
 * Shared guard for public forms. The church is resolved ONLY from the slug in
 * the URL — no organization id is ever accepted from the browser.
 * Returns null when the submission looks automated (silently "succeeds").
 */
async function guard(fd: FormData) {
  const slug = str(fd, "slug");
  const org = await findPublicOrganization(slug);
  const t = await getT(org?.language);
  if (!org || !org.formsEnabled) throw new NotFoundError(t("public.formUnavailable"));
  notDemo(org, t);
  const { ip } = await clientInfo();
  await rateLimit(`public:${org.slug}:${ip}`, 10, 3600);
  const started = Number(str(fd, "t"));
  const tooFast = !Number.isFinite(started) || Date.now() - started < MIN_FILL_MS;
  const honeypot = str(fd, "website").trim() !== "";
  return { org, t, bot: tooFast || honeypot };
}

const source = (fd: FormData) => (str(fd, "src") === "qr" ? ("qr" as const) : ("public_form" as const));
const text = (max: number) => z.string().trim().max(max);
const partDate = (t: T) => z.string().refine((v) => v !== "invalid", t("public.connect.err.date"));

export async function submitConnectCard(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { org, t, bot } = await guard(fd);
    const input = z
      .object({
        firstName: text(80).min(1, t("public.connect.err.firstName")),
        lastName: text(80),
        phone: phoneSchema,
        email: z
          .string()
          .trim()
          .toLowerCase()
          .max(200)
          .refine((v) => v === "" || z.email().safeParse(v).success, t("form.err.email")),
        howHeard: text(120),
        prayer: text(2000),
        prayerPrivacy: z.enum(["private", "team", "anonymous"]).catch("private"),
        dateOfBirth: partDate(t),
        gender: z.enum(["female", "male", ""]).catch(""),
        maritalStatus: z.enum(["single", "married", "engaged", "widowed", "divorced", "separated", ""]).catch(""),
        weddingAnniversary: partDate(t),
        city: text(100),
        address: text(300),
      })
      .superRefine((v, ctx) => {
        if (!v.phone && !v.email) ctx.addIssue({ code: "custom", path: ["phone"], message: t("public.connect.err.reach") });
      })
      .parse({
        firstName: str(fd, "firstName"),
        lastName: str(fd, "lastName"),
        phone: str(fd, "phone"),
        email: str(fd, "email"),
        howHeard: str(fd, "howHeard"),
        prayer: str(fd, "prayer"),
        prayerPrivacy: str(fd, "prayerPrivacy"),
        dateOfBirth: str(fd, "dateOfBirth"),
        gender: str(fd, "gender"),
        maritalStatus: str(fd, "maritalStatus"),
        weddingAnniversary: str(fd, "weddingAnniversary"),
        city: str(fd, "city"),
        address: str(fd, "address"),
      });
    const data = { name: input.firstName, church: org.name };
    if (bot) return { message: t("public.thankYou"), data };

    await runInTenant(org.id, null, async (tx) => {
      const ctx = systemCtx(org.id);
      await recordConnectCard(
        ctx,
        {
          firstName: input.firstName,
          lastName: input.lastName,
          phone: input.phone ?? "",
          email: input.email,
          howHeard: input.howHeard || null,
          wantsContact: bool(fd, "wantsContact"),
          wantsGroup: bool(fd, "wantsGroup"),
          whatsappOptIn: bool(fd, "whatsappOptIn"),
          source: source(fd),
          dateOfBirth: input.dateOfBirth,
          gender: input.gender,
          maritalStatus: input.maritalStatus,
          weddingAnniversary: input.maritalStatus === "married" ? input.weddingAnniversary : "",
          city: input.city,
          address: input.address,
        },
        // Linked to the person only when this card created them (see recordConnectCard).
        input.prayer.length >= 3
          ? { body: input.prayer, visibility: input.prayerPrivacy, submitterName: `${input.firstName} ${input.lastName}`.trim(), submitterContact: input.phone ?? (input.email || null) }
          : null,
        tx,
      );
    });
    return { message: t("public.thankYou"), data };
  });
}

/** Public event registration: finds or creates the person (new people start follow-up), respecting capacity. */
export async function submitEventRegistration(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { org, t, bot } = await guard(fd);
    const raw = {
      firstName: str(fd, "firstName"),
      lastName: str(fd, "lastName"),
      phone: str(fd, "phone"),
      email: str(fd, "email"),
      guests: str(fd, "guests") || "0",
      whatsappOptIn: bool(fd, "whatsappOptIn"),
    };
    const input = publicRegistrationInput.parse(raw);
    const eventId = str(fd, "eventId");
    if (bot) return { message: t("public.thankYou"), data: { name: input.firstName, already: false, status: "registered" } };
    const r = await runInTenant(org.id, null, (tx) => registerPublic(systemCtx(org.id), eventId, raw, tx));
    // A phone number or email isn't proof of who someone is: only show the ticket to whoever created the
    // person just now. Someone already on file gets it on their own phone or email instead.
    if (!r.showTicket) return { message: t("public.thankYou"), data: { name: input.firstName, already: r.already, status: r.status, sent: r.ticketSent } };
    const ticketUrl = `/c/${org.slug}/ticket/${r.ticketCode}`;
    return { message: t("public.thankYou"), data: { name: input.firstName, already: r.already, status: r.status, ticketUrl } };
  });
}

export async function submitPrayerRequest(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { org, t, bot } = await guard(fd);
    const anonymous = bool(fd, "anonymous");
    const input = z
      .object({
        body: text(4000).min(3, t("public.prayer.err.body")),
        category: z.enum(["general", "health", "family", "provision", "guidance", "salvation", "thanksgiving", "other"]).catch("general"),
        privacy: z.enum(["private", "team"]).catch("private"),
        name: text(120),
        contact: text(200),
        urgent: z.boolean(),
      })
      .parse({
        body: str(fd, "body"),
        category: str(fd, "category"),
        privacy: str(fd, "privacy"),
        name: str(fd, "name"),
        contact: str(fd, "contact"),
        urgent: bool(fd, "urgent"),
      });
    const data = { name: anonymous ? "" : input.name.split(" ")[0] ?? "", church: org.name };
    if (bot) return { message: t("public.thankYou"), data };
    if (input.contact && !z.email().safeParse(input.contact).success && !phoneSchema.safeParse(input.contact).success) {
      throw new ValidationError(t("public.prayer.err.contact"), { contact: [t("public.prayer.err.contactField")] });
    }
    await runInTenant(org.id, null, (tx) =>
      createPrayer(
        systemCtx(org.id),
        {
          body: input.body,
          category: input.category,
          urgency: input.urgent ? "urgent" : "normal",
          // Anonymous requests hide identity from everyone except prayer leaders.
          visibility: anonymous ? "anonymous" : input.privacy,
          submitterName: input.name || null,
          submitterContact: input.contact || null,
          source: source(fd),
        },
        tx,
      ),
    );
    return { message: t("public.thankYou"), data };
  });
}

/* ─────────────────────────── Self check-in ─────────────────────────── */

async function checkinGuard(fd: FormData) {
  const slug = str(fd, "slug");
  const org = await findPublicOrganization(slug);
  const t = await getT(org?.language);
  if (!org || !org.formsEnabled) throw new NotFoundError(t("public.checkin.unavailable"));
  notDemo(org, t);
  const { ip } = await clientInfo();
  // Families check in together on one phone, so this is looser than the other forms.
  await rateLimit(`checkin:${org.slug}:${ip}`, 40, 3600);
  return { org, ip, token: str(fd, "token") };
}

export async function checkinPhoneAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { org, ip, token } = await checkinGuard(fd);
    const phone = str(fd, "phone");
    const ids = fd.getAll("personId").filter((v): v is string => typeof v === "string");
    const choosing = ids.length > 0 || str(fd, "step") === "choose";
    // Looking up a number shows the first names on it, so lookups are capped tightly: per device (IP)
    // and per open check-in link, so the link can't be used to try number after number.
    if (!choosing) {
      await rateLimit(`checkin-lookup:${org.slug}:${ip}`, 15, 3600);
      await rateLimit(`checkin-lookup:${org.slug}:${createHash("sha256").update(token).digest("hex").slice(0, 16)}`, 600, 3600);
    }
    const r = choosing ? await checkin.checkInPeople(org.id, token, phone, ids) : await checkin.checkInByPhone(org.id, token, phone);
    return { data: { ...r, phone } };
  });
}

export async function checkinFirstTimeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { org, token } = await checkinGuard(fd);
    const r = await checkin.checkInFirstTimer(org.id, token, {
      firstName: str(fd, "firstName"),
      lastName: str(fd, "lastName"),
      phone: str(fd, "phone"),
      email: str(fd, "email"),
      whatsappOptIn: bool(fd, "whatsappOptIn"),
    });
    return { data: r };
  });
}

/** A volunteer answers a rota request from the link in their message. */
async function serveGuard(fd: FormData) {
  const org = await findPublicOrganization(str(fd, "slug"));
  const t = await getT(org?.language);
  if (!org) throw new NotFoundError(t("public.serve.invalidTitle"));
  notDemo(org, t);
  const { ip } = await clientInfo();
  await rateLimit(`serve:${org.slug}:${ip}`, 30, 3600);
  revalidatePath(`/c/${org.slug}/serve/${str(fd, "token")}`);
  return { org, t };
}

export async function respondServeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { org, t } = await serveGuard(fd);
    const answer = str(fd, "answer") === "accept" ? "accept" : "decline";
    await serving.respond(org.id, str(fd, "token"), answer, str(fd, "reply"));
    return answer === "accept" ? t("public.serve.thanksYes") : t("public.serve.thanksNo");
  });
}

export async function addAwayAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { org, t } = await serveGuard(fd);
    await serving.addBlockoutByToken(org.id, str(fd, "token"), { startsOn: str(fd, "startsOn"), endsOn: str(fd, "endsOn") || str(fd, "startsOn"), reason: str(fd, "reason") });
    return t("public.serve.awaySaved");
  });
}

export async function removeAwayAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { org, t } = await serveGuard(fd);
    await serving.removeBlockout({ orgId: org.id, token: str(fd, "token") }, str(fd, "id"));
    return t("public.serve.removed");
  });
}

