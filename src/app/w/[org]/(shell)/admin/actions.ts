"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/ui/form";
import { NOTIFICATION_TYPES } from "@/lib/constants";
import { act, bool, list, str } from "@/server/action";
import { requireOrg } from "@/server/authz/context";
import * as admin from "@/server/services/admin";
import { uploadImage } from "@/server/services/files";
import { milestoneFrom, saveStageScripts, saveStages } from "@/server/services/followup";
import { markNotificationsRead, savePreferences } from "@/server/services/notifications";
import * as teamWa from "@/server/services/team-whatsapp";
import { rateLimit } from "@/server/rate-limit";
import { updateOrganizationProfile, updateOrganizationSettings } from "@/server/services/organizations";
import { ValidationError } from "@/server/errors";
import { updateChurchSecurity } from "@/server/services/security";
import * as customFields from "@/server/services/custom-fields";
import * as membership from "@/server/services/membership";
import * as sms from "@/server/services/sms";
import { connectGiving } from "@/server/services/online-giving";

const slugOf = (fd: FormData) => str(fd, "slug");
const refresh = (slug: string, path: string) => revalidatePath(`/w/${slug}${path}`, "layout");

/* ─────────────── Team ─────────────── */

export async function inviteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "users.manage");
    const res = await admin.inviteMember(ctx, { email: str(fd, "email"), roleId: str(fd, "roleId") });
    refresh(ctx.org.slug, "/admin/team");
    return {
      message: res.emailed ? `Invitation sent to ${str(fd, "email").trim()}.` : "Invitation created. Email isn't configured, so share this link yourself:",
      data: { link: res.link, emailed: res.emailed },
    };
  });
}

export async function revokeInviteAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "users.manage");
    await admin.revokeInvitation(ctx, str(fd, "id"));
    refresh(ctx.org.slug, "/admin/team");
    return "Invitation revoked.";
  });
}

export async function changeRoleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "roles.manage");
    await admin.changeMemberRole(ctx, str(fd, "membershipId"), str(fd, "roleId"));
    refresh(ctx.org.slug, "/admin/team");
    return "Role updated.";
  });
}

export async function memberStatusAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "users.manage");
    const status = str(fd, "status");
    if (status !== "active" && status !== "suspended" && status !== "removed") throw new ValidationError("Unknown status.");
    await admin.setMemberStatus(ctx, str(fd, "membershipId"), status);
    refresh(ctx.org.slug, "/admin/team");
    return status === "removed" ? "Removed from your team." : status === "suspended" ? "Access suspended." : "Access restored.";
  });
}

export async function overridesAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "permissions.manage");
    await admin.setMemberOverrides(ctx, str(fd, "membershipId"), list(fd, "grant"), list(fd, "revoke"));
    refresh(ctx.org.slug, "/admin/team");
    return "Individual permissions saved.";
  });
}

/* ─────────────── Roles ─────────────── */

export async function saveRoleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "roles.manage");
    const id = str(fd, "id") || null;
    await admin.saveRole(ctx, id, { name: str(fd, "name"), description: str(fd, "description") || null, permissions: list(fd, "permissions") });
    refresh(ctx.org.slug, "/admin/roles");
    return id ? "Role saved." : "Role created.";
  });
}

export async function deleteRoleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "roles.manage");
    await admin.deleteRole(ctx, str(fd, "id"));
    refresh(ctx.org.slug, "/admin/roles");
    return "Role deleted.";
  });
}

/* ─────────────── Church settings ─────────────── */

const opt = (fd: FormData, k: string) => str(fd, k).trim() || null;

export async function profileAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "organization.manage");
    const name = str(fd, "name").trim();
    if (name.length < 2) throw new ValidationError("Enter your church's name.", { name: ["Required"] });
    const tz = str(fd, "timezone");
    if (tz && !Intl.supportedValuesOf("timeZone").includes(tz)) throw new ValidationError("Choose a valid time zone.");
    const email = opt(fd, "email");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ValidationError("Enter a valid email address.", { email: ["Invalid email"] });
    const urlOk = (v: string | null) => !v || /^https?:\/\/[^\s]+$/i.test(v);
    const website = opt(fd, "website");
    if (!urlOk(website)) throw new ValidationError("Website should start with https://", { website: ["Invalid URL"] });
    const socialLinks: Record<string, string> = {};
    for (const k of ["instagram", "facebook", "youtube", "x"]) {
      const v = opt(fd, `social_${k}`);
      if (v) {
        if (!urlOk(v)) throw new ValidationError(`The ${k} link should start with https://`);
        socialLinks[k] = v.slice(0, 300);
      }
    }
    await updateOrganizationProfile(ctx, {
      name: name.slice(0, 100),
      description: opt(fd, "description")?.slice(0, 1000) ?? null,
      address: opt(fd, "address")?.slice(0, 300) ?? null,
      city: opt(fd, "city")?.slice(0, 100) ?? null,
      country: opt(fd, "country")?.slice(0, 100) ?? null,
      ...(tz ? { timezone: tz } : {}),
      phone: opt(fd, "phone")?.slice(0, 40) ?? null,
      email,
      website,
      ...(fd.has("size") ? { size: opt(fd, "size"), churchType: opt(fd, "churchType") } : {}),
      socialLinks,
    });
    refresh(ctx.org.slug, "");
    return "Church profile saved.";
  });
}

export async function logoAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "organization.manage");
    if (bool(fd, "remove")) {
      await updateOrganizationProfile(ctx, { logoFileId: null });
      refresh(ctx.org.slug, "");
      return "Logo removed.";
    }
    const f = fd.get("logo");
    const id = await uploadImage(ctx, f instanceof File ? f : null, { isPublic: true, purpose: "church logo" });
    await updateOrganizationProfile(ctx, { logoFileId: id });
    refresh(ctx.org.slug, "");
    return "Logo updated.";
  });
}

const num = (fd: FormData, k: string, min: number, max: number, labelText: string) => {
  const n = Number(str(fd, k));
  if (!Number.isInteger(n) || n < min || n > max) throw new ValidationError(`${labelText} must be between ${min} and ${max}.`, { [k]: [`${min}–${max}`] });
  return n;
};

export async function settingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "organization.manage");
    await updateOrganizationSettings(ctx, {
      followUpDueHours: num(fd, "followUpDueHours", 1, 336, "Follow-up due time"),
      escalateAfterHours: num(fd, "escalateAfterHours", 1, 336, "Escalation time"),
      absenceThresholdWeeks: num(fd, "absenceThresholdWeeks", 1, 26, "Absence threshold"),
      discipleshipStallDays: num(fd, "discipleshipStallDays", 3, 180, "Discipleship check-in window"),
      publicFormsEnabled: bool(fd, "publicFormsEnabled"),
      memberAppEnabled: bool(fd, "memberAppEnabled"),
    });
    refresh(ctx.org.slug, "/admin/organization");
    return "Settings saved.";
  });
}

export async function ministriesAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "organization.manage");
    const ministries = [...new Set([...list(fd, "ministries"), ...str(fd, "custom").split(",")].map((m) => m.trim().slice(0, 60)).filter(Boolean))].slice(0, 40);
    await updateOrganizationSettings(ctx, { ministries });
    refresh(ctx.org.slug, "/admin/organization");
    return "Ministries saved.";
  });
}

/* ─────────────── Profile fields & membership numbers ─────────────── */

export async function customFieldAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "organization.manage");
    const id = str(fd, "id") || null;
    const intent = str(fd, "intent");
    if (id && (intent === "archive" || intent === "restore")) {
      await customFields.setCustomFieldArchived(ctx, id, intent === "archive");
      refresh(ctx.org.slug, "");
      return intent === "archive" ? "Field hidden. Values already entered are kept." : "Field restored.";
    }
    if (id && (intent === "up" || intent === "down")) {
      await customFields.moveCustomField(ctx, id, intent);
      refresh(ctx.org.slug, "");
      return;
    }
    await customFields.saveCustomField(ctx, id, {
      label: str(fd, "label"),
      type: str(fd, "type") as "text",
      options: str(fd, "options")
        .split(/\r?\n/)
        .map((o) => o.trim())
        .filter(Boolean),
    });
    refresh(ctx.org.slug, "");
    return id ? "Field saved." : "Field added.";
  });
}

export async function membershipSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "organization.manage");
    if (str(fd, "intent") === "number") {
      const n = await membership.numberCurrentMembers(ctx);
      refresh(ctx.org.slug, "");
      return n ? `Gave numbers to ${n} ${n === 1 ? "member" : "members"}.` : "Every member already has a number.";
    }
    const next = Number(str(fd, "next"));
    if (!Number.isInteger(next) || next < 1) throw new ValidationError("The next number must be a whole number, 1 or more.", { next: ["1 or more"] });
    await membership.saveMembershipSettings(ctx, { prefix: str(fd, "prefix"), auto: bool(fd, "auto"), next });
    refresh(ctx.org.slug, "");
    return "Membership numbers saved.";
  });
}

export async function stagesAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "organization.manage");
    const ids = fd.getAll("stageId").map(String);
    const names = fd.getAll("stageName").map(String);
    const milestones = fd.getAll("stageMilestone").map(String);
    await saveStages(ctx, names.map((name, i) => ({ id: ids[i] || undefined, name, milestone: milestoneFrom(milestones, i, names.length) })));
    refresh(ctx.org.slug, "/admin/organization");
    return "Journey stages saved.";
  });
}

export async function scriptsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "organization.manage");
    const ids = fd.getAll("stageId").map(String);
    const scripts = fd.getAll("script").map(String);
    await saveStageScripts(ctx, ids.map((id, i) => ({ id, script: scripts[i] ?? null })));
    refresh(ctx.org.slug, "/admin/organization");
    return "Call scripts saved.";
  });
}

/* ─────────────── Integrations & billing ─────────────── */

export async function connectWhatsAppAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "integrations.manage");
    await admin.connectWhatsApp(ctx, {
      accessToken: str(fd, "accessToken"),
      phoneNumberId: str(fd, "phoneNumberId"),
      templateName: str(fd, "templateName"),
      templateLanguage: str(fd, "templateLanguage"),
    });
    refresh(ctx.org.slug, "/admin/integrations");
    return "WhatsApp is connected. Send yourself a test message to check everything works.";
  });
}

export async function saveWhatsAppTemplateAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "integrations.manage");
    await admin.saveWhatsAppTemplate(ctx, { templateName: str(fd, "templateName"), templateLanguage: str(fd, "templateLanguage") });
    refresh(ctx.org.slug, "/admin/integrations");
    return str(fd, "templateName") ? "Template saved. Messages outside the 24-hour window will use it." : "Template removed.";
  });
}

export async function testWhatsAppAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "integrations.manage");
    const to = await admin.sendWhatsAppTest(ctx, str(fd, "phone"));
    return `Test message sent to ${to}. It should arrive on WhatsApp within a few seconds.`;
  });
}

export async function disconnectAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "integrations.manage");
    const p = str(fd, "provider");
    const provider = p === "sms" || p === "paystack" ? p : "whatsapp";
    await admin.disconnectIntegration(ctx, provider);
    refresh(ctx.org.slug, "/admin/integrations");
    return `${{ sms: "SMS", paystack: "Online giving", whatsapp: "WhatsApp" }[provider]} disconnected. Credentials were deleted.`;
  });
}

export async function connectSmsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "integrations.manage");
    await sms.connectSms(ctx, { apiKey: str(fd, "apiKey"), senderId: str(fd, "senderId"), route: (str(fd, "route") || "generic") as "generic", fallback: bool(fd, "fallback") });
    refresh(ctx.org.slug, "/admin/integrations");
    return "SMS connected. Send yourself a test to check your sender ID.";
  });
}

export async function smsSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "integrations.manage");
    await sms.saveSmsSettings(ctx, { senderId: str(fd, "senderId"), route: str(fd, "route") || "generic", fallback: bool(fd, "fallback") });
    refresh(ctx.org.slug, "/admin/integrations");
    return "SMS settings saved.";
  });
}

export async function testSmsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "integrations.manage");
    const to = await sms.sendSmsTest(ctx, str(fd, "phone"));
    return `Test SMS sent to ${to}.`;
  });
}

/* ─────────────── Account & notifications (any member) ─────────────── */

export async function preferencesAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd));
    const prefs: Record<string, { inApp: boolean; email: boolean; whatsapp: boolean; push?: boolean }> = {};
    for (const t of NOTIFICATION_TYPES) {
      prefs[t.key] = { inApp: bool(fd, `${t.key}:inApp`), email: bool(fd, `${t.key}:email`), whatsapp: bool(fd, `${t.key}:whatsapp`), push: fd.has("pushShown") ? bool(fd, `${t.key}:push`) : undefined };
    }
    await savePreferences(ctx, prefs);
    return "Notification preferences saved.";
  });
}

export async function myWhatsAppAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd));
    if (str(fd, "intent") === "test") {
      await rateLimit(`team-wa-test:${ctx.userId}`, 5, 3600);
      await teamWa.sendMyWhatsAppTest(ctx);
      return "Test sent. Check WhatsApp on your phone.";
    }
    const phone = await teamWa.saveMyWhatsAppNumber(ctx, str(fd, "phone"));
    refresh(ctx.org.slug, "/account");
    return phone ? `Saved. Alerts you switch on below will go to ${phone}.` : "WhatsApp number removed.";
  });
}

export async function markAllReadAction(fd: FormData) {
  const ctx = await requireOrg(slugOf(fd));
  // The demo church is read-only: notifications there stay unread.
  if (!ctx.org.demo) await markNotificationsRead(ctx);
  refresh(ctx.org.slug, "");
}

export async function openNotificationAction(fd: FormData) {
  const ctx = await requireOrg(slugOf(fd));
  const id = str(fd, "id");
  if (!ctx.org.demo && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) await markNotificationsRead(ctx, id);
  const href = str(fd, "href");
  // Only same-workspace relative paths.
  // Notifications from before links were workspace-relative may still carry "/w/<slug>/…".
  const relative = href.startsWith(`/w/${ctx.org.slug}/`) ? href.slice(`/w/${ctx.org.slug}`.length) : href;
  const safe =
    relative === "" ? "" : /^#[a-z0-9-]+$/i.test(relative) ? relative : relative.startsWith("/") && !relative.startsWith("//") ? relative : "/notifications";
  refresh(ctx.org.slug, "");
  redirect(`/w/${ctx.org.slug}${safe}`);
}

/* ─────────────── Security ─────────────── */

export async function churchSecurityAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "users.manage");
    await updateChurchSecurity(ctx, { requireTwoFactor: str(fd, "requireTwoFactor"), idleTimeoutMinutes: str(fd, "idleTimeoutMinutes") });
    refresh(ctx.org.slug, "/admin/security");
    return "Security settings saved.";
  });
}

export async function connectGivingAction(_: ActionState, fd: FormData): Promise<ActionState> {
  return act(async () => {
    const ctx = await requireOrg(slugOf(fd), "integrations.manage");
    const mode = await connectGiving(ctx, { secretKey: str(fd, "secretKey") });
    refresh(ctx.org.slug, "/admin/integrations");
    return mode === "test"
      ? "Paystack connected in test mode. Gifts use Paystack's test cards and no real money moves."
      : "Paystack connected. Now add the webhook URL below in your Paystack settings.";
  });
}
