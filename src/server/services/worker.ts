import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { systemCtx } from "@/server/authz/context";
import { runAsSystem, runInTenant } from "@/server/db";
import { automations, organizations, users, type AutomationStep } from "@/server/db/schema";
import { appUrl, sendEmail } from "@/server/email";
import { scanAbsences } from "./absence";
import { sendClassReminders } from "./discipleship-classes";
import { sendAppointmentReminders } from "./care-appointments";
import { sendServingReminders } from "./serving";
import { releaseExpiredHolds } from "./event-tickets";
import { notifyTodaysCelebrations } from "./celebrations";
import { sendReportReminders } from "./group-reports";
import { fireDailyTriggers, runDelayedStep, runStep } from "./automation-engine";
import { processEscalations, processOverdueTasks } from "./followup";
import { claimDueJobs, finishJob } from "./jobs";
import { deliverMessage } from "./messaging";
import { deliverPush } from "./push";
import { deliverTeamWhatsApp } from "./team-whatsapp";

/**
 * Processes due background jobs and periodic checks. Invoked by Vercel Cron
 * (/api/cron) and opportunistically after user actions via `after()`.
 */
export async function processDueJobs(limit = 25) {
  const jobs = await claimDueJobs(limit);
  for (const job of jobs) {
    try {
      if (job.kind === "send_message") {
        await deliverMessage(job.organizationId, String(job.payload.messageId));
      } else if (job.kind === "notification_email") {
        const [u] = await runAsSystem((tx) => tx.select({ email: users.email }).from(users).where(eq(users.id, String(job.payload.userId))));
        const [org] = await runAsSystem((tx) =>
          tx.select({ name: organizations.name, slug: organizations.slug }).from(organizations).where(eq(organizations.id, job.organizationId)),
        );
        if (u && org) {
          const href = String(job.payload.href || "");
          await sendEmail({
            to: u.email,
            subject: `${job.payload.title} · ${org.name}`,
            text: `${job.payload.title}\n\n${job.payload.body ?? ""}\n\n${appUrl(`/w/${org.slug}${href}`)}`,
          });
        }
      } else if (job.kind === "notification_whatsapp") {
        // Not retried: a failed or skipped alert is logged, and the in-app/email copy still stands.
        const why = await deliverTeamWhatsApp(job.organizationId, {
          userId: String(job.payload.userId),
          type: String(job.payload.type),
          title: String(job.payload.title),
          href: String(job.payload.href ?? ""),
        });
        if (why) console.warn("[koin:team-whatsapp]", why);
      } else if (job.kind === "notification_push") {
        // Not retried either: the in-app notification is the record; dead devices are removed as found.
        const r = await deliverPush(job.organizationId, {
          userId: String(job.payload.userId),
          type: String(job.payload.type),
          title: String(job.payload.title),
          href: String(job.payload.href ?? ""),
        });
        if (r.reason) console.warn("[koin:push]", r.reason);
      } else if (job.kind === "automation_run_step") {
        await runDelayedStep(job.organizationId, String(job.payload.runId), Number(job.payload.index));
      } else if (job.kind === "automation_step") {
        // Queued before the automation studio: run the step as it was.
        const ctx = systemCtx(job.organizationId);
        await runInTenant(job.organizationId, null, async (tx) => {
          const [a] = await tx
            .select()
            .from(automations)
            .where(and(eq(automations.id, String(job.payload.automationId)), eq(automations.organizationId, job.organizationId)));
          if (!a?.isEnabled) return;
          await runStep(ctx, tx, a, job.payload.step as AutomationStep, job.payload.subject as { personId: string; followUpId: string; wantsContact: boolean });
        });
      }
      await finishJob(job.id);
    } catch (e) {
      await finishJob(job.id, e instanceof Error ? e.message : "Job failed", job.attempts);
    }
  }
  return jobs.length;
}

const liveChurches = () =>
  runAsSystem((tx) => tx.select({ id: organizations.id }).from(organizations).where(and(isNull(organizations.deletedAt), isNull(organizations.deletionScheduledFor), eq(organizations.isDemo, false))));

export async function runPeriodicChecks() {
  const orgs = await liveChurches();
  let overdue = 0;
  let celebrations = 0;
  let escalated = 0;
  let absences = 0;
  let reportReminders = 0;
  let classReminders = 0;
  let appointmentReminders = 0;
  let servingReminders = 0;
  let waitlistMoved = 0;
  for (const o of orgs) {
    overdue += await processOverdueTasks(systemCtx(o.id));
    escalated += await processEscalations(systemCtx(o.id));
    celebrations += await notifyTodaysCelebrations(systemCtx(o.id));
    absences += (await scanAbsences(systemCtx(o.id))).opened;
    reportReminders += await sendReportReminders(systemCtx(o.id));
    classReminders += await sendClassReminders(systemCtx(o.id));
    appointmentReminders += await sendAppointmentReminders(systemCtx(o.id));
    servingReminders += await sendServingReminders(systemCtx(o.id));
    await fireDailyTriggers(systemCtx(o.id));
    waitlistMoved += await releaseExpiredHolds(o.id);
  }
  return { organizations: orgs.length, overdueNotified: overdue, escalated, celebrationsNotified: celebrations, absenceReviewsOpened: absences, reportReminders, classReminders, appointmentReminders, servingReminders, waitlistMoved };
}

/** Escalates late follow-ups in every church. Cheap, so the frequent job endpoint runs it too. */
export async function runEscalations() {
  let escalated = 0;
  for (const o of await liveChurches()) {
    escalated += await processEscalations(systemCtx(o.id));
    // Class reminders are cheap and time-sensitive, so the frequent run sends them too.
    await sendClassReminders(systemCtx(o.id));
    await sendAppointmentReminders(systemCtx(o.id));
    // Unpaid holds last 30 minutes, so the waiting list should move soon after.
    await releaseExpiredHolds(o.id);
  }
  return escalated;
}
