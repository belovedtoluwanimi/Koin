/** Reports: one period everywhere, breakdown tables, CSV and the shared return rate. */
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { addDays, todayIn, weekdayOf } from "@/lib/dates";
import { WEEKDAYS } from "@/lib/constants";
import { runInTenant } from "@/server/db";
import { attendance, followUpTasks, groupMembers, groupReports, groups } from "@/server/db/schema";
import * as fu from "@/server/services/followup";
import { reportTables, summaryTable, tableCsv } from "@/server/services/report-tables";
import { dashboardKpis, reportsOverview, resolvePeriod } from "@/server/services/reports";
import { createPerson } from "@/server/services/people";
import { makeChurch } from "../support/factory";

describe("reports", () => {
  it("breaks down group reports, follow-up outcomes and workers for the chosen dates", async () => {
    const C = await makeChurch("Reports Breakdown");
    const worker = await C.member("followup_team", "Tola Worker");
    const today = todayIn(C.owner.org.timezone);
    const from = addDays(today, -27); // four full weeks
    const member = await createPerson(C.owner, { firstName: "Member", status: "member" });

    const g = await runInTenant(C.orgId, null, async (tx) => {
      const [g] = await tx
        .insert(groups)
        .values({ organizationId: C.orgId, name: "Ikeja Fellowship", kind: "house_fellowship", meetingDay: WEEKDAYS[weekdayOf(today)], leaderId: C.owner.userId, createdAt: new Date(`${from}T00:00:00Z`) })
        .returning();
      await tx.insert(groupMembers).values({ organizationId: C.orgId, groupId: g!.id, personId: member.id });
      await tx.insert(attendance).values({ organizationId: C.orgId, personId: member.id, kind: "group", groupId: g!.id, date: today });
      await tx.insert(groupReports).values({ organizationId: C.orgId, groupId: g!.id, meetingDate: today, met: true, present: 6, visitors: [{ name: "A", phone: null, personId: null }, { name: "B", phone: null, personId: null }], offeringMinor: 250000 });
      return g!;
    });

    const v = await fu.createVisitor(C.owner, { firstName: "Visitor", phone: "+234 803 811 0001", assignedToId: worker.userId });
    const [task] = await runInTenant(C.orgId, null, (tx) => tx.select().from(followUpTasks).where(eq(followUpTasks.followUpId, v.followUpId)));
    await fu.completeTask(worker, task!.id, { result: "no_answer" });

    const period = await resolvePeriod(C.owner, { from, to: today });
    const tables = await reportTables(C.owner, period);
    const byKey = Object.fromEntries(tables.map((t) => [t.key, t]));
    expect(Object.keys(byKey)).toEqual(["services", "groups", "group_reports", "outcomes", "workers", "absence"]);

    expect(byKey.group_reports!.rows[0]).toMatchObject({ group: "Ikeja Fellowship", expected: 4, reports: 1, missing: 3, average: 6, visitors: 2, offering: 2500 });
    expect(byKey.groups!.rows.find((r) => r.group === g.name)).toMatchObject({ members: 1, meetings: 1, people: 1, reach: 100 });
    expect(byKey.outcomes!.rows.find((r) => r.outcome === "No answer")).toMatchObject({ count: 1, contact: "No" });
    expect(byKey.workers!.rows.find((r) => r.worker === "Tola Worker")).toMatchObject({ completed: 1, reached: 0, reachRate: 0 });

    // An earlier period sees none of it.
    const before = await reportTables(C.owner, await resolvePeriod(C.owner, { from: addDays(today, -90), to: addDays(today, -60) }));
    expect(before.find((t) => t.key === "group_reports")!.rows[0]).toMatchObject({ reports: 0, expected: 0 });
    expect(before.find((t) => t.key === "outcomes")!.rows).toEqual([]);

    const csv = tableCsv(byKey.group_reports!);
    expect(csv.startsWith("﻿Group,Leader,Expected,Sent,Missing")).toBe(true);
    expect(csv).toContain("Ikeja Fellowship");
  });

  it("only shows sections the viewer's role allows", async () => {
    const C = await makeChurch("Reports Roles");
    const limited = { ...C.owner, can: (p: Parameters<typeof C.owner.can>[0]) => p !== "followup.assign" && p !== "attendance.view" && p !== "attendance.record" && C.owner.can(p) };
    const tables = await reportTables(limited as typeof C.owner, await resolvePeriod(C.owner, {}));
    expect(tables.map((t) => t.key)).toEqual(["groups", "group_reports", "outcomes", "absence"]);
    const onlyWorkers = await reportTables(C.owner, await resolvePeriod(C.owner, {}), "workers");
    expect(onlyWorkers.map((t) => t.key)).toEqual(["workers"]);
  });

  it("uses one return rate on the dashboard and in reports", async () => {
    const C = await makeChurch("Return Rate");
    const today = todayIn(C.owner.org.timezone);
    const first = addDays(today, -40);
    const back = await createPerson(C.owner, { firstName: "Came", lastName: "Back", firstVisitAt: first });
    await createPerson(C.owner, { firstName: "Once", lastName: "Only", firstVisitAt: first });
    await createPerson(C.owner, { firstName: "Too", lastName: "Recent", firstVisitAt: addDays(today, -3) });
    await runInTenant(C.orgId, null, (tx) => tx.insert(attendance).values({ organizationId: C.orgId, personId: back.id, kind: "service", date: addDays(first, 7) }));

    const o = await reportsOverview(C.owner, await resolvePeriod(C.owner, { days: "90" }));
    expect(o.people!.returning).toMatchObject({ cohort: 2, returned: 1, rate: 50 });
    const k = await dashboardKpis(C.owner);
    expect(k.firstTimers).toMatchObject({ cohort: 2, returnRate: 50 });
    // A period that's all in the last four weeks has nobody to measure yet.
    expect((await reportsOverview(C.owner, await resolvePeriod(C.owner, { days: "7" }))).people!.returning.rate).toBeNull();

    const summary = summaryTable(o);
    expect(summary.rows.find((r) => r.measure === "Return rate (%)")).toMatchObject({ value: 50 });
  });
});
