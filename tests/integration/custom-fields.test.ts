/** The church's own profile fields, membership numbers and person photos. */
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { runInTenant } from "@/server/db";
import { files, people } from "@/server/db/schema";
import { ForbiddenError, ValidationError } from "@/server/errors";
import * as cf from "@/server/services/custom-fields";
import * as membership from "@/server/services/membership";
import { mergePeople } from "@/server/services/people-tools";
import { commitImport, createPerson, exportPeopleCsv, listPeople, previewImport, updatePerson } from "@/server/services/people";
import { makeChurch } from "../support/factory";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const png = () => new File([PNG], "p.png", { type: "image/png" });

describe("custom profile fields", () => {
  it("adds, validates, stores, filters and keeps values of hidden fields", async () => {
    const C = await makeChurch("Fields Church");
    const baptised = await cf.saveCustomField(C.owner, null, { label: "Baptised?", type: "yes_no" });
    const dept = await cf.saveCustomField(C.owner, null, { label: "Department", type: "select", options: ["Choir", "Media", "Choir"] });
    const since = await cf.saveCustomField(C.owner, null, { label: "Worker since", type: "date" });
    await expect(cf.saveCustomField(C.owner, null, { label: "department", type: "text" })).rejects.toBeInstanceOf(ValidationError);
    await expect(cf.saveCustomField(C.owner, null, { label: "One choice", type: "select", options: ["Only"] })).rejects.toBeInstanceOf(ValidationError);
    const pastor = await C.member("pastor", "Pastor P");
    await expect(cf.saveCustomField(pastor, null, { label: "Nope", type: "text" })).rejects.toBeInstanceOf(ForbiddenError);
    expect((await cf.listCustomFields(C.owner)).find((f) => f.id === dept)!.options).toEqual(["Choir", "Media"]);

    const ada = await createPerson(C.owner, { firstName: "Ada", custom: { [baptised]: "yes", [dept]: "choir", [since]: "2020-05-01", unknown: "x" } });
    expect(ada.custom).toEqual({ [baptised]: true, [dept]: "Choir", [since]: "2020-05-01" });
    await expect(createPerson(C.owner, { firstName: "Bad", custom: { [dept]: "Ushering" } })).rejects.toThrow(/Department: choose one of Choir, Media/);
    await expect(createPerson(C.owner, { firstName: "Bad", custom: { [since]: "last year" } })).rejects.toBeInstanceOf(ValidationError);
    await createPerson(C.owner, { firstName: "Ben", custom: { [baptised]: "no" } });

    // Filters: by answer, filled in, blank.
    const names = async (field: string, value: string) => (await listPeople(C.owner, { field, value })).rows.map((r) => r.firstName).sort();
    expect(await names(baptised, "true")).toEqual(["Ada"]);
    expect(await names(baptised, "false")).toEqual(["Ben"]);
    expect(await names(dept, "*")).toEqual(["Ada"]);
    expect(await names(dept, "-")).toEqual(["Ben"]);
    expect(await names(dept, "CHOIR")).toEqual(["Ada"]);

    // Hiding a field: editing the person keeps its value; clearing an active field removes it.
    await cf.setCustomFieldArchived(C.owner, since, true);
    const edited = await updatePerson(C.owner, ada.id, { custom: { [baptised]: "", [dept]: "Media" } });
    expect(edited.custom).toEqual({ [dept]: "Media", [since]: "2020-05-01" });
    // An edit that doesn't send custom values leaves them alone.
    expect((await updatePerson(C.owner, ada.id, { city: "Ikeja" })).custom).toEqual(edited.custom);

    await cf.moveCustomField(C.owner, dept, "up");
    expect((await cf.listCustomFields(C.owner)).map((f) => f.label)).toEqual(["Department", "Baptised?"]);
    expect((await cf.listCustomFields(C.owner, { includeArchived: true })).find((f) => f.id === since)!.archived).toBe(true);
  });

  it("exports and imports custom fields and membership numbers", async () => {
    const C = await makeChurch("Fields Export");
    const dept = await cf.saveCustomField(C.owner, null, { label: "Department", type: "select", options: ["Choir", "Media"] });
    await cf.saveCustomField(C.owner, null, { label: "Status", type: "text" });
    await createPerson(C.owner, { firstName: "Ada", lastName: "Export", status: "member", membershipNumber: "M-7", custom: { [dept]: "Media" } });
    const csv = await exportPeopleCsv(C.owner);
    const [header, row] = csv.split("\n");
    // "status" is taken by KOIN's own column, so the field's column gets a prefix.
    expect(header).toContain("membership_number");
    expect(header!.endsWith(",department,field_status")).toBe(true);
    expect(row).toContain("M-7");
    expect(row!.endsWith(",Media,")).toBe(true);

    const file = [
      "first_name,status,membership_number,department",
      "Ben,member,M-7,Choir",
      "Cy,member,M-8,Ushering",
      "Di,member,M-9,choir",
      "Ed,member,M-9,",
    ].join("\n");
    const preview = await previewImport(C.owner, file);
    const err = (n: string) => preview.rows.find((r) => r.data.firstName === n)!.errors.join(" ");
    expect(err("Ben")).toMatch(/M-7 already belongs to Ada Export/);
    expect(err("Cy")).toMatch(/Department: choose one of/);
    expect(err("Di")).toBe("");
    expect(err("Ed")).toMatch(/M-9 is also on line 4/);
    expect((await commitImport(C.owner, file)).imported).toBe(1);
    const di = (await listPeople(C.owner, { q: "M-9" })).rows;
    expect(di.map((r) => r.firstName)).toEqual(["Di"]);
    const [row2] = await runInTenant(C.orgId, null, (tx) => tx.select().from(people).where(eq(people.id, di[0]!.id)));
    expect(row2!.custom).toEqual({ [dept]: "Choir" });
  });
});

describe("membership numbers", () => {
  it("numbers new members automatically, keeps numbers unique, and numbers current members in join order", async () => {
    const C = await makeChurch("Numbers Church");
    // Members from before numbering was set up.
    await membership.saveMembershipSettings(C.owner, { prefix: "", auto: false, next: 1 });
    const late = await createPerson(C.owner, { firstName: "Late", status: "member", joinedAt: "2022-01-01" });
    const early = await createPerson(C.owner, { firstName: "Early", status: "member", joinedAt: "2015-06-01" });
    expect(late.membershipNumber).toBeNull();

    await membership.saveMembershipSettings(C.owner, { prefix: "GCC-", auto: true, next: 41 });
    expect(await membership.membershipSettings(C.owner)).toMatchObject({ prefix: "GCC-", auto: true, next: 41, unnumbered: 2 });
    // Someone typed GCC-0042 by hand: it's skipped.
    await createPerson(C.owner, { firstName: "Hand", membershipNumber: "GCC-0042" });
    expect(await membership.numberCurrentMembers(C.owner)).toBe(2);
    const num = async (id: string) => (await runInTenant(C.orgId, null, (tx) => tx.select().from(people).where(eq(people.id, id))))[0]!.membershipNumber;
    expect(await num(early.id)).toBe("GCC-0041");
    expect(await num(late.id)).toBe("GCC-0043");
    expect(await membership.numberCurrentMembers(C.owner)).toBe(0);

    // Becoming a member hands out the next number; a visitor gets none.
    const v = await createPerson(C.owner, { firstName: "Visitor" });
    expect(v.membershipNumber).toBeNull();
    expect((await updatePerson(C.owner, v.id, { status: "member" })).membershipNumber).toBe("GCC-0044");
    expect((await createPerson(C.owner, { firstName: "New", status: "member" })).membershipNumber).toBe("GCC-0045");

    // Unique within the church, with a friendly message; another church can use the same number.
    await expect(updatePerson(C.owner, v.id, { membershipNumber: "GCC-0041" })).rejects.toThrow(/already belongs to Early/);
    const Other = await makeChurch("Numbers Other");
    await expect(createPerson(Other.owner, { firstName: "Same", membershipNumber: "GCC-0041" })).resolves.toBeTruthy();
    await expect(membership.saveMembershipSettings(C.owner, { prefix: "bad!", auto: true, next: 1 })).rejects.toThrow();
  });

  it("merging moves the duplicate's number and fills in custom values", async () => {
    const C = await makeChurch("Numbers Merge");
    const f = await cf.saveCustomField(C.owner, null, { label: "Title", type: "text" });
    const keep = await createPerson(C.owner, { firstName: "Keep", lastName: "Me", status: "regular" });
    const dupe = await createPerson(C.owner, { firstName: "Keep", lastName: "Me", membershipNumber: "001", custom: { [f]: "Deacon" } });
    await mergePeople(C.owner, keep.id, dupe.id);
    const [row] = await runInTenant(C.orgId, null, (tx) => tx.select().from(people).where(eq(people.id, keep.id)));
    expect(row).toMatchObject({ membershipNumber: "001", custom: { [f]: "Deacon" } });
  });
});

describe("person photos", () => {
  it("uploads a private photo, replaces it (deleting the old file) and removes it", async () => {
    const C = await makeChurch("Photo Church");
    const p = await createPerson(C.owner, { firstName: "Pic" });
    const first = await membership.setPersonPhoto(C.owner, p.id, png());
    const second = await membership.setPersonPhoto(C.owner, p.id, png());
    const fileRows = await runInTenant(C.orgId, null, (tx) => tx.select({ id: files.id, isPublic: files.isPublic }).from(files).where(eq(files.organizationId, C.orgId)));
    expect(fileRows).toEqual([{ id: second, isPublic: false }]);
    expect(first).not.toBe(second);
    await expect(membership.setPersonPhoto(C.owner, p.id, new File([Buffer.from("not an image")], "x.png"))).rejects.toBeInstanceOf(ValidationError);
    const viewer = await C.member("followup_team", "Volunteer V");
    await expect(membership.setPersonPhoto(viewer, p.id, png())).rejects.toBeInstanceOf(ForbiddenError);
    await membership.setPersonPhoto(C.owner, p.id, null);
    expect((await listPeople(C.owner, {})).rows[0]!.photoFileId).toBeNull();
    expect(await runInTenant(C.orgId, null, (tx) => tx.select().from(files).where(eq(files.organizationId, C.orgId)))).toEqual([]);
  });
});
