/** Actions that reach a person by id need directory access (or a group the sender leads); private photos need People access. */
import { describe, expect, it } from "vitest";
import { ForbiddenError } from "@/server/errors";
import { getFileForRequest, uploadImage } from "@/server/services/files";
import * as groups from "@/server/services/groups";
import * as membership from "@/server/services/membership";
import * as msg from "@/server/services/messaging";
import { createPerson } from "@/server/services/people";
import { makeChurch } from "../support/factory";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const png = () => new File([PNG], "p.png", { type: "image/png" });

describe("messaging a person by id", () => {
  it("needs people.view, or the person being in a group the sender leads", async () => {
    const C = await makeChurch("Gate Msg");
    const leader = await C.member("group_leader", "Group Leader");
    const inGroup = await createPerson(C.owner, { firstName: "Member", phone: "+2348031110001" });
    const outside = await createPerson(C.owner, { firstName: "Stranger", phone: "+2348031110002" });
    const g = await groups.saveGroup(C.owner, null, { name: "Home Cell", leaderId: leader.userId });
    await groups.addGroupMembers(C.owner, g, [inGroup.id]);

    // The leader messages their own group member…
    expect((await msg.sendMessage(leader, { personId: inGroup.id, channel: "whatsapp", body: "See you Friday" })).personId).toBe(inGroup.id);
    // …but not anyone else in the church.
    await expect(msg.sendMessage(leader, { personId: outside.id, channel: "whatsapp", body: "Hi" })).rejects.toBeInstanceOf(ForbiddenError);
    // Someone with the directory can.
    const care = await C.member("care_team", "Care Person");
    expect((await msg.sendMessage(care, { personId: outside.id, channel: "whatsapp", body: "Hi" })).personId).toBe(outside.id);
  });
});

describe("private files", () => {
  it("serves a person's photo only to members who can see People; public files stay public", async () => {
    const C = await makeChurch("Gate Files");
    const p = await createPerson(C.owner, { firstName: "Pic" });
    const photo = (await membership.setPersonPhoto(C.owner, p.id, png()))!;
    const viewer = await C.member("care_team", "Has People");
    const noDirectory = await C.member("prayer_team", "No People");
    const D = await makeChurch("Gate Files Other");

    expect(await getFileForRequest(photo, { id: C.owner.userId })).not.toBeNull();
    expect(await getFileForRequest(photo, { id: viewer.userId })).not.toBeNull();
    expect(await getFileForRequest(photo, { id: noDirectory.userId })).toBeNull();
    expect(await getFileForRequest(photo, { id: D.owner.userId })).toBeNull();
    expect(await getFileForRequest(photo, null)).toBeNull();
    const logo = await uploadImage(C.owner, png(), { isPublic: true, purpose: "church logo" });
    expect(await getFileForRequest(logo, null)).not.toBeNull();
  });
});
