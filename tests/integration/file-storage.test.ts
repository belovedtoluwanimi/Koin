/** File storage: with a bucket set up, uploads go there, old files move across, and replaced photos are deleted. */
import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { runAsSystem, runInTenant } from "@/server/db";
import { files } from "@/server/db/schema";
import { moveFilesToStorage } from "@/server/services/files";
import * as membership from "@/server/services/membership";
import { createPerson } from "@/server/services/people";
import { checkStorage, clean } from "@/server/storage";
import { makeChurch } from "../support/factory";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const png = () => new File([PNG], "p.png", { type: "image/png" });

/** A pretend bucket: what was put, by path. */
const bucket = new Map<string, Uint8Array>();
const requests: { method: string; url: string; auth: string }[] = [];

beforeAll(() => {
  Object.assign(process.env, {
    STORAGE_ENDPOINT: "https://store.example.test",
    STORAGE_BUCKET: "koin-files",
    STORAGE_ACCESS_KEY_ID: "test-key",
    STORAGE_SECRET_ACCESS_KEY: "test-secret",
  });
});

function mockBucket() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Request | string, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init);
      const path = new URL(req.url).pathname;
      requests.push({ method: req.method, url: req.url, auth: req.headers.get("authorization") ?? "" });
      if (req.method === "PUT") {
        bucket.set(path, new Uint8Array(await req.arrayBuffer()));
        return new Response(null, { status: 200 });
      }
      if (req.method === "DELETE") {
        bucket.delete(path);
        return new Response(null, { status: 204 });
      }
      const body = bucket.get(path);
      return body ? new Response(body as Uint8Array<ArrayBuffer>, { status: 200 }) : new Response("NoSuchKey", { status: 404 });
    }),
  );
}
afterEach(() => vi.unstubAllGlobals());

describe("file storage", () => {
  it("puts new uploads in the bucket, signed, and deletes a replaced photo there", async () => {
    mockBucket();
    const C = await makeChurch("Storage Church");
    const p = await createPerson(C.owner, { firstName: "Pic" });
    const first = await membership.setPersonPhoto(C.owner, p.id, png());
    const [row] = await runInTenant(C.orgId, null, (tx) => tx.select().from(files).where(eq(files.id, first!)));
    expect(row).toMatchObject({ data: null, storageKey: `${C.orgId}/${first}`, sizeBytes: PNG.length });
    const put = requests.find((r) => r.method === "PUT")!;
    expect(put.url).toBe(`https://store.example.test/koin-files/${C.orgId}/${first}`);
    expect(put.auth).toMatch(/^AWS4-HMAC-SHA256 Credential=test-key\//);
    expect(Buffer.from(bucket.get(`/koin-files/${C.orgId}/${first}`)!)).toEqual(PNG);

    await membership.setPersonPhoto(C.owner, p.id, png());
    expect(bucket.has(`/koin-files/${C.orgId}/${first}`)).toBe(false);
  });

  it("moves files kept in the database into the bucket", async () => {
    mockBucket();
    const C = await makeChurch("Storage Move");
    const [old] = await runAsSystem((tx) =>
      tx.insert(files).values({ organizationId: C.orgId, contentType: "image/png", sizeBytes: PNG.length, isPublic: true, data: PNG }).returning({ id: files.id }),
    );
    // Other test files may have left files in the database too: keep moving until this one has gone.
    for (let i = 0; i < 50; i++) {
      const [r] = await runAsSystem((tx) => tx.select({ key: files.storageKey }).from(files).where(eq(files.id, old!.id)));
      if (r?.key) break;
      await moveFilesToStorage(100);
    }
    const [moved] = await runAsSystem((tx) => tx.select().from(files).where(eq(files.id, old!.id)));
    expect(moved).toMatchObject({ data: null, storageKey: `${C.orgId}/${old!.id}` });
    expect(Buffer.from(bucket.get(`/koin-files/${C.orgId}/${old!.id}`)!)).toEqual(PNG);
  });
  it("keeps the upload working when storage refuses it (wrong key or bucket)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<Error><Code>SignatureDoesNotMatch</Code></Error>", { status: 403 })));
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const C = await makeChurch("Storage Refused");
    const p = await createPerson(C.owner, { firstName: "Pic" });
    const id = await membership.setPersonPhoto(C.owner, p.id, png());
    const [row] = await runInTenant(C.orgId, null, (tx) => tx.select().from(files).where(eq(files.id, id!)));
    expect(row!.storageKey).toBeNull();
    expect(Buffer.from(row!.data!)).toEqual(PNG);
    expect(String(spy.mock.calls.flat().join(" "))).toContain("SignatureDoesNotMatch");
    spy.mockRestore();
  });
  it("the storage check does a round trip, and explains a refusal in words", async () => {
    mockBucket();
    expect(await checkStorage()).toMatchObject({ ok: true });
    expect([...bucket.keys()].some((k) => k.includes("_koin-check"))).toBe(false);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<Error><Code>InvalidArgument</Code><Message>Credential access key has length 40, should be 32</Message></Error>", { status: 400 })));
    const r = await checkStorage();
    expect(r.ok).toBe(false);
    expect(r.message).toContain("InvalidArgument: Credential access key has length 40, should be 32");
    expect(r.message).not.toContain("test-secret");
  });
  it("ignores spaces, line breaks and quote marks pasted around the settings", () => {
    expect(clean(' "0123456789abcdef0123456789abcdef"\n')).toBe("0123456789abcdef0123456789abcdef");
    expect(clean("'koin-files' ")).toBe("koin-files");
    expect(clean("  ")).toBeUndefined();
    expect(clean('ab"cd')).toBe('ab"cd');
  });
});
