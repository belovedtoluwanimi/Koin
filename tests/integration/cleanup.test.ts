/** Things that used to do nothing or lose data: cancelling a follow-up, removing a discipleship step. */
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { runInTenant } from "@/server/db";
import { discipleshipProgress, followUpTasks } from "@/server/db/schema";
import { ForbiddenError } from "@/server/errors";
import { listActivities } from "@/server/services/activity";
import * as disc from "@/server/services/discipleship";
import * as fu from "@/server/services/followup";
import { createPerson } from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

let C: TestChurch;
beforeAll(async () => {
  C = await makeChurch("Cleanup");
});

describe("cancelling a follow-up", () => {
  it("team members cancel their own, not others'; the reason goes on the timeline", async () => {
    const volunteer = await C.member("followup_team", "Volunteer");
    const other = await C.member("followup_team", "Other volunteer");
    const p = await createPerson(C.owner, { firstName: "Moved", lastName: "Away" });
    const tomorrow = new Date(Date.now() + 86_400_000);
    const mine = await fu.createTask(C.owner, { personId: p.id, title: "Welcome call", dueAt: tomorrow, assignedToId: volunteer.userId });
    const theirs = await fu.createTask(C.owner, { personId: p.id, title: "Visit", dueAt: tomorrow, assignedToId: other.userId });

    await expect(fu.cancelTask(volunteer, theirs.id)).rejects.toBeInstanceOf(ForbiddenError);
    await fu.cancelTask(volunteer, mine.id, "Relocated to Abuja");
    await expect(fu.cancelTask(volunteer, mine.id)).rejects.toThrow(/already closed/);

    const [row] = await runInTenant(C.orgId, null, (tx) => tx.select().from(followUpTasks).where(eq(followUpTasks.id, mine.id)));
    expect(row!.status).toBe("cancelled");
    expect(row!.outcome).toBe("Relocated to Abuja");
    const timeline = await listActivities(C.owner, { personId: p.id, permissions: C.owner.permissions });
    expect(timeline.map((t) => t.summary)).toContain("Follow-up cancelled — Welcome call: Relocated to Abuja");

    // A leader who assigns follow-ups can cancel anyone's.
    await fu.cancelTask(C.owner, theirs.id);
    expect((await fu.listTasks(other, "mine")).some((t) => t.id === theirs.id)).toBe(false);
  });
});

describe("removing a discipleship step", () => {
  it("keeps who completed it, and counts progress on the remaining steps", async () => {
    const id = await disc.savePathway(C.owner, null, { name: "Foundations", steps: [{ title: "One" }, { title: "Two" }, { title: "Three" }] });
    const steps = (await disc.getPathway(C.owner, id)).steps;
    const p = await createPerson(C.owner, { firstName: "Learner" });
    const part = await disc.enrolParticipant(C.owner, id, p.id);
    await disc.toggleStep(C.owner, part.id, steps[0]!.id, true);
    await disc.toggleStep(C.owner, part.id, steps[1]!.id, true);

    // Remove step "Two" (completed): the record stays; the pathway now has two steps, one done.
    await disc.savePathway(C.owner, id, { name: "Foundations", steps: [steps[0]!, steps[2]!].map((s) => ({ id: s.id, title: s.title })) });
    const after = await disc.getPathway(C.owner, id);
    expect(after.steps.map((s) => s.title)).toEqual(["One", "Three"]);
    const kept = await runInTenant(C.orgId, null, (tx) =>
      tx.select().from(discipleshipProgress).where(and(eq(discipleshipProgress.participantId, part.id), eq(discipleshipProgress.stepId, steps[1]!.id))),
    );
    expect(kept).toHaveLength(1);
    expect(after.participants.find((x) => x.id === part.id)!.completedSteps).toEqual([steps[0]!.id]);
    await expect(disc.toggleStep(C.owner, part.id, steps[1]!.id, false)).rejects.toThrow(/removed from the pathway/);

    // Finishing the remaining step completes the pathway (two of two, not two of three).
    const done = await disc.toggleStep(C.owner, part.id, steps[2]!.id, true);
    expect(done.finished).toBe(true);
  });
});
