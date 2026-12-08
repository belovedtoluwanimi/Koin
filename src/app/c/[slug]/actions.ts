"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionState } from "@/components/ui/form";
import { act, bool, DEMO_MESSAGE, str } from "@/server/action";
import { clientInfo } from "@/server/auth/session";
import { systemCtx } from "@/server/authz/context";
import { runInTenant } from "@/server/db";
import { NotFoundError, ValidationError } from "@/server/errors";
import { rateLimit } from "@/server/rate-limit";
import { startTicketPayment } from "@/server/services/event-tickets";
import { publicRegistrationInput, registerPublic } from "@/server/services/events";
import { createVisitor } from "@/server/services/followup";
import { findPublicOrganization } from "@/server/services/organizations";
import { phoneSchema } from "@/server/services/people";
import { startGift } from "@/server/services/online-giving";
import { createPrayer } from "@/server/services/prayer";
import * as serving from "@/server/services/serving";
import * as checkin from "@/server/services/checkin";

const MIN_FILL_MS = 3000;

/** The demo church's public pages can be looked at, but nothing sent from them is saved. */
function notDemo(org: { isDemo: boolean }) {
  if (org.isDemo) throw new ValidationError(DEMO_MESSAGE);
}

/**
 * Shared guard for public forms. The church is resolved ONLY from the slug in
 * the URL — no organization id is ever accepted from the browser.
 * Returns null when the submission looks automated (silently "succeeds").
 */
async function guard(fd: FormData) {
  const slug = str(fd, "slug");
  const org = await findPublicOrganization(slug);
  if (!org || !org.formsEnabled) throw new NotFoundError("This form isn't available.");
  notDemo(org);
  const { ip } = await clientInfo();
  await rateLimit(`public:${org.slug}:${ip}`, 10, 3600);
  const started = Number(str(fd, "t"));
  const tooFast = !Number.isFinite(started) || Date.now() - started < MIN_FILL_MS;
  const honeypot = str(fd, "website").trim() !== "";
  return { org, bot: tooFast || honeypot };
}

const source = (fd: FormData) => (str(fd, "src") === "qr" ? ("qr" as const) : ("public_form" as const));
const text = (max: number) => z.string().trim().max(max);
const partDate = z.string().refine((v) => v !== "invalid", "Choose a day and month that exist (the year is optional)");

export async function submitConnectCard(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { org, bot } = await guard(fd);
    const input = z
      .object({
        firstName: text(80).min(1, "Please tell us your first name"),
        lastName: text(80),
        phone: phoneSchema,
        email: z
          .string()
          .trim()
          .toLowerCase()
          .max(200)
          .refine((v) => v === "" || z.email().safeParse(v).success, "Enter a valid email address"),
        howHeard: text(120),
        prayer: text(2000),
        prayerPrivacy: z.enum(["private", "team", "anonymous"]).catch("private"),
        dateOfBirth: partDate,
        gender: z.enum(["female", "male", ""]).catch(""),
        maritalStatus: z.enum(["single", "married", "engaged", "widowed", "divorced", "separated", ""]).catch(""),
        weddingAnniversary: partDate,
        city: text(100),
        address: text(300),
      })
      .superRefine((v, ctx) => {
        if (!v.phone && !v.email) ctx.addIssue({ code: "custom", path: ["phone"], message: "Leave a phone number or email so we can reach you" });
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
    if (bot) return { message: "Thank you", data };

    await runInTenant(org.id, null, async (tx) => {
      const ctx = systemCtx(org.id);
      const res = await createVisitor(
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
        tx,
      );
      if (input.prayer.length >= 3) {
        await createPrayer(
          ctx,
          {
            body: input.prayer,
            visibility: input.prayerPrivacy,
            personId: res.personId,
            submitterName: `${input.firstName} ${input.lastName}`.trim(),
            submitterContact: input.phone ?? input.email ?? null,
            source: source(fd),
          },
          tx,
        );
      }
    });
    return { message: "Thank you", data };
  });
}

/** Public event registration: finds or creates the person (new people start follow-up), respecting capacity. */
export async function submitEventRegistration(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { org, bot } = await guard(fd);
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
    if (bot) return { message: "Thank you", data: { name: input.firstName, already: false, status: "registered" } };
    const r = await runInTenant(org.id, null, (tx) => registerPublic(systemCtx(org.id), eventId, raw, tx));
    const ticketUrl = `/c/${org.slug}/ticket/${r.ticketCode}`;
    let payUrl: string | null = null;
    if (r.status === "pending_payment") {
      // Straight on to Paystack; if that fails, their ticket page has a Pay button to try again.
      payUrl = await startTicketPayment(org, r.ticketCode).catch(() => null);
    }
    return { message: "Thank you", data: { name: input.firstName, already: r.already, status: r.status, ticketUrl, payUrl } };
  });
}

export async function submitPrayerRequest(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { org, bot } = await guard(fd);
    const anonymous = bool(fd, "anonymous");
    const input = z
      .object({
        body: text(4000).min(3, "Share a little about what we can pray for"),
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
    if (bot) return { message: "Thank you", data };
    if (input.contact && !z.email().safeParse(input.contact).success && !phoneSchema.safeParse(input.contact).success) {
      throw new ValidationError("Enter a valid phone number or email, or leave it blank.", { contact: ["Enter a valid phone number or email"] });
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
    return { message: "Thank you", data };
  });
}

/* ─────────────────────────── Self check-in ─────────────────────────── */

async function checkinGuard(fd: FormData) {
  const slug = str(fd, "slug");
  const org = await findPublicOrganization(slug);
  if (!org || !org.formsEnabled) throw new NotFoundError("Check-in isn't available.");
  notDemo(org);
  const { ip } = await clientInfo();
  // Families check in together on one phone, so this is looser than the other forms.
  await rateLimit(`checkin:${org.slug}:${ip}`, 40, 3600);
  return { org, token: str(fd, "token") };
}

export async function checkinPhoneAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const { org, token } = await checkinGuard(fd);
    const phone = str(fd, "phone");
    const ids = fd.getAll("personId").filter((v): v is string => typeof v === "string");
    const r = ids.length || str(fd, "step") === "choose" ? await checkin.checkInPeople(org.id, token, phone, ids) : await checkin.checkInByPhone(org.id, token, phone);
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

/** Starts an online gift and hands back the church's own Paystack payment page. */
export async function startGiftAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const org = await findPublicOrganization(str(fd, "slug"));
    if (!org) throw new NotFoundError("This page isn't available.");
    notDemo(org);
    const { ip } = await clientInfo();
    await rateLimit(`give:${org.slug}:${ip}`, 10, 3600);
    if (str(fd, "website").trim() !== "") throw new ValidationError("Please try again.");
    const url = await startGift(org, { fundId: str(fd, "fundId"), amount: str(fd, "amount"), name: str(fd, "name"), email: str(fd, "email"), phone: str(fd, "phone") });
    return { message: "Taking you to Paystack…", data: { url } };
  });
}

/** A volunteer answers a rota request from the link in their message. */
async function serveGuard(fd: FormData) {
  const org = await findPublicOrganization(str(fd, "slug"));
  if (!org) throw new NotFoundError("This link isn't valid any more.");
  notDemo(org);
  const { ip } = await clientInfo();
  await rateLimit(`serve:${org.slug}:${ip}`, 30, 3600);
  revalidatePath(`/c/${org.slug}/serve/${str(fd, "token")}`);
  return org;
}

export async function respondServeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const org = await serveGuard(fd);
    const answer = str(fd, "answer") === "accept" ? "accept" : "decline";
    await serving.respond(org.id, str(fd, "token"), answer, str(fd, "reply"));
    return answer === "accept" ? "Thank you! You're on the rota." : "Thanks for letting us know. We'll ask someone else.";
  });
}

export async function addAwayAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const org = await serveGuard(fd);
    await serving.addBlockoutByToken(org.id, str(fd, "token"), { startsOn: str(fd, "startsOn"), endsOn: str(fd, "endsOn") || str(fd, "startsOn"), reason: str(fd, "reason") });
    return "Saved. We won't ask you to serve on those dates.";
  });
}

export async function removeAwayAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const org = await serveGuard(fd);
    await serving.removeBlockout({ orgId: org.id, token: str(fd, "token") }, str(fd, "id"));
    return "Removed.";
  });
}

/** Pay for a ticket that's waiting for payment (from the ticket page). */
export async function payTicketAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const org = await findPublicOrganization(str(fd, "slug"));
    if (!org) throw new NotFoundError("This page isn't available.");
    notDemo(org);
    const { ip } = await clientInfo();
    await rateLimit(`ticket-pay:${org.slug}:${ip}`, 20, 3600);
    return { data: { url: await startTicketPayment(org, str(fd, "code")) } };
  });
}
