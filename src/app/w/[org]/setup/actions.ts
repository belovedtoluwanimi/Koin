"use server";

import { count, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { act, bool, list, str } from "@/server/action";
import { requireOrg, type OrgContext } from "@/server/authz/context";
import { discipleshipPathways } from "@/server/db/schema";
import { ValidationError } from "@/server/errors";
import { setVisitorAutomationEnabled } from "@/server/services/automations";
import { uploadImage } from "@/server/services/files";
import { milestoneFrom, saveStages } from "@/server/services/followup";
import {
  createDefaultPathway,
  setOnboardingStep,
  updateOrganizationProfile,
  updateOrganizationSettings,
} from "@/server/services/organizations";

const opt = (fd: FormData, k: string, max = 200) => str(fd, k).trim().slice(0, max) || null;

/** Runs a step's save, records progress, then moves to the next step. */
async function step(fd: FormData, next: number, fn: (ctx: OrgContext) => Promise<void>): Promise<ActionState> {
  let slug = "";
  const res = await act(async () => {
    const ctx = await requireOrg(str(fd, "slug"), "organization.manage");
    slug = ctx.org.slug;
    await fn(ctx);
    await setOnboardingStep(ctx, next);
  });
  if (res?.error) return res;
  redirect(`/w/${slug}/setup?step=${next}`);
}

export async function setupInfoAction(_: ActionState, fd: FormData) {
  return step(fd, 4, async (ctx) => {
    const name = str(fd, "name").trim();
    if (name.length < 2) throw new ValidationError("Enter your church's name.", { name: ["Required"] });
    const email = opt(fd, "email");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ValidationError("Enter a valid email address.", { email: ["Invalid email"] });
    const website = opt(fd, "website", 300);
    if (website && !/^https?:\/\/\S+$/i.test(website)) throw new ValidationError("Website should start with https://", { website: ["Invalid URL"] });
    const tz = str(fd, "timezone");
    await updateOrganizationProfile(ctx, {
      name: name.slice(0, 100),
      description: opt(fd, "description", 1000),
      address: opt(fd, "address", 300),
      city: opt(fd, "city", 100),
      country: opt(fd, "country", 100),
      phone: opt(fd, "phone", 40),
      email,
      website,
      ...(Intl.supportedValuesOf("timeZone").includes(tz) ? { timezone: tz } : {}),
    });
  });
}

export async function setupLogoAction(_: ActionState, fd: FormData) {
  return step(fd, 5, async (ctx) => {
    const f = fd.get("logo");
    const id = await uploadImage(ctx, f instanceof File ? f : null, { isPublic: true, purpose: "church logo" });
    await updateOrganizationProfile(ctx, { logoFileId: id });
  });
}

export async function setupSizeAction(_: ActionState, fd: FormData) {
  return step(fd, 6, async (ctx) => {
    await updateOrganizationProfile(ctx, { size: opt(fd, "size", 40), churchType: opt(fd, "churchType", 60) });
  });
}

export async function setupMinistriesAction(_: ActionState, fd: FormData) {
  return step(fd, 8, async (ctx) => {
    const ministries = [...new Set([...list(fd, "ministries"), ...str(fd, "custom").split(",")].map((m) => m.trim().slice(0, 60)).filter(Boolean))].slice(0, 40);
    await updateOrganizationSettings(ctx, { ministries });
  });
}

export async function setupFollowUpAction(_: ActionState, fd: FormData) {
  return step(fd, 9, async (ctx) => {
    const ids = fd.getAll("stageId").map(String);
    const names = fd.getAll("stageName").map(String);
    const milestones = fd.getAll("stageMilestone").map(String);
    await saveStages(ctx, names.map((name, i) => ({ id: ids[i] || undefined, name, milestone: milestoneFrom(milestones, i, names.length) })));
    const hours = Number(str(fd, "followUpDueHours"));
    if (!Number.isInteger(hours) || hours < 1 || hours > 336) throw new ValidationError("Choose between 1 and 336 hours.", { followUpDueHours: ["1–336"] });
    await updateOrganizationSettings(ctx, { followUpDueHours: hours });
    await setVisitorAutomationEnabled(ctx, bool(fd, "automation")).catch(() => {});
  });
}

export async function setupPathwayAction(_: ActionState, fd: FormData) {
  return step(fd, 10, async (ctx) => {
    ctx.require("discipleship.manage");
    await ctx.run(async (tx) => {
      const [existing] = await tx.select({ n: count() }).from(discipleshipPathways).where(eq(discipleshipPathways.organizationId, ctx.orgId));
      if ((existing?.n ?? 0) === 0) await createDefaultPathway(tx, ctx.orgId);
    });
  });
}

/** Skip/continue without saving anything for this step. */
export async function setupSkipAction(fd: FormData) {
  const ctx = await requireOrg(str(fd, "slug"), "organization.manage");
  const next = Math.min(Math.max(Number(str(fd, "next")) || 3, 3), 10);
  await setOnboardingStep(ctx, next);
  redirect(`/w/${ctx.org.slug}/setup?step=${next}`);
}

export async function setupFinishAction(fd: FormData) {
  const ctx = await requireOrg(str(fd, "slug"), "organization.manage");
  await setOnboardingStep(ctx, 10, true);
  redirect(`/w/${ctx.org.slug}`);
}
