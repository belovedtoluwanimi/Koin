/** Audit log filters and CSV export. */
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { runInTenant } from "@/server/db";
import { auditLogs } from "@/server/db/schema";
import { audit, auditFilterOptions, cleanAuditFilters, exportAuditCsv, kindLabel, listAuditLog } from "@/server/services/audit";
import { makeChurch } from "../support/factory";

describe("audit log", () => {
  it("filters by who, what, when and words, and exports what's filtered", async () => {
    const C = await makeChurch("Audit Filters");
    const other = await makeChurch("Audit Other");
    const pastor = await C.member("pastor", "Pastor Audit");
    const at = (iso: string) => new Date(iso);
    await runInTenant(C.orgId, null, async (tx) => {
      await tx.delete(auditLogs).where(eq(auditLogs.organizationId, C.orgId));
      await tx.insert(auditLogs).values([
        { organizationId: C.orgId, actorId: C.owner.userId, action: "user.role_changed", summary: "Changed Ada's role to Pastor", createdAt: at("2026-11-02T09:00:00Z") },
        { organizationId: C.orgId, actorId: pastor.userId, action: "people.exported", summary: "Exported 40 people", createdAt: at("2026-11-10T09:00:00Z") },
        { organizationId: C.orgId, actorId: pastor.userId, action: "person.deleted", summary: "=HYPERLINK(\"x\") deleted a person", createdAt: at("2026-11-20T23:30:00Z") },
        { organizationId: C.orgId, actorId: null, action: "event.created", summary: "Created the Harvest event", createdAt: at("2026-11-25T09:00:00Z") },
      ]);
    });
    await runInTenant(other.orgId, null, (tx) => audit(tx, { orgId: other.orgId, userId: null }, { action: "user.role_changed", summary: "Other church entry" }));

    const list = (raw: Record<string, string>) => listAuditLog(C.owner, { filters: cleanAuditFilters(raw) }).then((r) => r.map((x) => x.summary));
    expect(await list({})).toHaveLength(4);
    expect(await list({ actor: pastor.userId })).toEqual(["=HYPERLINK(\"x\") deleted a person", "Exported 40 people"]);
    expect(await list({ actor: "system" })).toEqual(["Created the Harvest event"]);
    // "People" covers person.* and people.* entries.
    expect(kindLabel("person")).toBe("People");
    expect(await list({ kind: "person" })).toEqual(["=HYPERLINK(\"x\") deleted a person", "Exported 40 people"]);
    expect(await list({ q: "EXPORTED" })).toEqual(["Exported 40 people"]);
    expect(await list({ q: "100%" })).toEqual([]);
    // Days are the church's (Lagos, UTC+1): 23:30 UTC on the 20th is 00:30 on the 21st in Lagos.
    expect(await list({ from: "2026-11-21", to: "2026-11-21" })).toEqual(["=HYPERLINK(\"x\") deleted a person"]);
    expect(await list({ from: "2026-11-01", to: "2026-11-10" })).toEqual(["Exported 40 people", "Changed Ada's role to Pastor"]);
    // Bad values are ignored rather than trusted.
    expect(cleanAuditFilters({ actor: "x' or 1=1", kind: "../", from: "yesterday", q: "  " })).toEqual({});

    const options = await auditFilterOptions(C.owner);
    expect(options.actors.map((a) => a.name).sort()).toEqual([C.owner.user.name, "Pastor Audit"].sort());
    expect(options.kinds.map((k) => k.label)).toEqual(["Events", "People", "Sign-ins and accounts"]);

    // The export follows the filters, is safe to open in a spreadsheet, and is itself recorded.
    const csv = await exportAuditCsv(C.owner, cleanAuditFilters({ actor: pastor.userId }), "203.0.113.5");
    const lines = csv.trim().split("\n");
    expect(lines[0]).toBe("When (Africa/Lagos),Who,Email,What,Kind,Action,IP address");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toMatch(/^2026-11-21 00:30:00,Pastor Audit,/);
    expect(lines[1]).toContain(`"'=HYPERLINK(""x"") deleted a person"`);
    expect(csv).not.toContain("Other church entry");
    const [latest] = await listAuditLog(C.owner, { limit: 1 });
    expect(latest).toMatchObject({ action: "audit.exported", summary: "Exported the audit log (2 entries; one person)", ipAddress: "203.0.113.5" });

    // Only people who can see the log can filter or export it.
    await expect(exportAuditCsv(pastor, {})).rejects.toThrow(/permission/);
  });
});
