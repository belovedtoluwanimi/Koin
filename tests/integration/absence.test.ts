/** The one absence rule: regulars (by any kind of attendance) not seen in N weeks, only when the church is recording. */
import { describe, expect, it } from "vitest";
import { addDays, todayIn } from "@/lib/dates";
import { runInTenant } from "@/server/db";
import { attendance } from "@/server/db/schema";
import { listAbsentPeople } from "@/server/services/absence";
import { createPerson } from "@/server/services/people";
import { makeChurch, type TestChurch } from "../support/factory";

async function seen(C: TestChurch, personId: string, daysAgo: number[], kind: "service" | "group" | "event" = "group") {
  const today = todayIn(C.owner.org.timezone);
  await runInTenant(C.orgId, null, (tx) =>
    tx.insert(attendance).values(daysAgo.map((d) => ({ organizationId: C.orgId, personId, kind, date: addDays(today, -d) }))),
  );
}

describe("absence", () => {
  it("counts every kind of attendance, flags regulars only, and only while the church is recording", async () => {
    const C = await makeChurch("Absence rule");
    const drifted = await createPerson(C.owner, { firstName: "Drifted", status: "member" });
    const present = await createPerson(C.owner, { firstName: "Present", status: "regular" });
    const oneOff = await createPerson(C.owner, { firstName: "Once", status: "regular" });

    // Before any recent records, nobody is flagged, even someone who used to come.
    await seen(C, drifted.id, [30, 37, 44, 51]);
    let res = await listAbsentPeople(C.owner);
    expect(res.enoughRecords).toBe(false);
    expect(res.people).toHaveLength(0);

    // The church records house fellowship weekly; Present keeps coming, Drifted stopped, Once came one time.
    await seen(C, present.id, [2, 9, 16, 30, 37, 44]);
    await seen(C, oneOff.id, [40]);
    res = await listAbsentPeople(C.owner);
    expect(res.enoughRecords).toBe(true);
    expect(res.weeks).toBe(3);
    expect(res.people.map((p) => p.firstName)).toEqual(["Drifted"]);
    expect(res.people[0]!.lastSeen).toBe(addDays(todayIn(C.owner.org.timezone), -30));

    // Seen at an event this week: no longer absent.
    await seen(C, drifted.id, [1], "event");
    expect((await listAbsentPeople(C.owner)).people).toHaveLength(0);
  });
});
