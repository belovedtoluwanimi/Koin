import "server-only";
import { AwsClient } from "aws4fetch";
import { env } from "@/server/env";

/**
 * File storage in an S3-compatible bucket (Cloudflare R2, AWS S3, Backblaze B2…), set up with the
 * STORAGE_* environment variables. The bucket stays private: files are always served through
 * /api/files/[id], which checks who's asking, so links and permissions don't change when files move.
 */

type Store = { client: AwsClient; base: string };
let cached: { key: string; store: Store | null } | undefined;

/** Settings pasted into a dashboard often pick up spaces, line breaks or quote marks around them. */
export const clean = (v: string | undefined) => v?.trim().replace(/^(["'])([\s\S]*)\1$/, "$2").trim() || undefined;

function store(): Store | null {
  const raw = env();
  const e = {
    STORAGE_ENDPOINT: clean(raw.STORAGE_ENDPOINT),
    STORAGE_BUCKET: clean(raw.STORAGE_BUCKET),
    STORAGE_ACCESS_KEY_ID: clean(raw.STORAGE_ACCESS_KEY_ID),
    STORAGE_SECRET_ACCESS_KEY: clean(raw.STORAGE_SECRET_ACCESS_KEY),
    STORAGE_REGION: clean(raw.STORAGE_REGION) ?? "auto",
  };
  const key = [e.STORAGE_ENDPOINT, e.STORAGE_BUCKET, e.STORAGE_ACCESS_KEY_ID, e.STORAGE_REGION].join("|");
  if (cached?.key === key) return cached.store;
  const ready = e.STORAGE_ENDPOINT && e.STORAGE_BUCKET && e.STORAGE_ACCESS_KEY_ID && e.STORAGE_SECRET_ACCESS_KEY;
  const s = ready
    ? {
        client: new AwsClient({ accessKeyId: e.STORAGE_ACCESS_KEY_ID!, secretAccessKey: e.STORAGE_SECRET_ACCESS_KEY!, service: "s3", region: e.STORAGE_REGION }),
        // Path-style URLs work with every S3-compatible service.
        base: `${e.STORAGE_ENDPOINT!.replace(/\/+$/, "")}/${encodeURIComponent(e.STORAGE_BUCKET!)}`,
      }
    : null;
  cached = { key, store: s };
  return s;
}

/** File storage is set up, so new files go to the bucket. */
export const storageConfigured = () => store() !== null;

const url = (s: Store, key: string) => `${s.base}/${key.split("/").map(encodeURIComponent).join("/")}`;

export class StorageError extends Error {}

export async function putObject(key: string, data: Uint8Array<ArrayBuffer>, contentType: string) {
  const s = store();
  if (!s) throw new StorageError("File storage isn't set up");
  const res = await s.client.fetch(url(s, key), {
    method: "PUT",
    body: data,
    headers: { "Content-Type": contentType, "Content-Length": String(data.byteLength) },
  });
  if (!res.ok) throw new StorageError(`File storage refused the upload (${res.status}${await reason(res)})`);
}

/** The service's error code (e.g. "SignatureDoesNotMatch", "NoSuchBucket"), so the logs say what to fix. */
async function reason(res: Response): Promise<string> {
  const body = await res.text().catch(() => "");
  const code = body.match(/<Code>([^<]+)<\/Code>/)?.[1];
  // The message explains it in words (e.g. "Credential access key has length 40, should be 32"); it never contains the secret.
  const message = body.match(/<Message>([^<]+)<\/Message>/)?.[1];
  return code ? ` ${code}${message ? `: ${message.slice(0, 200)}` : ""}` : "";
}

/** The file's bytes, or null if it isn't there. */
export async function getObject(key: string): Promise<Uint8Array | null> {
  const s = store();
  if (!s) throw new StorageError("File storage isn't set up");
  const res = await s.client.fetch(url(s, key));
  if (res.status === 404) return null;
  if (!res.ok) throw new StorageError(`File storage couldn't send the file (${res.status}${await reason(res)})`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Deletes a file; a file that's already gone is fine. Never throws: a leftover file is harmless. */
export async function deleteObject(key: string) {
  const s = store();
  if (!s) return false;
  try {
    const res = await s.client.fetch(url(s, key), { method: "DELETE" });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

/**
 * Tries a real round trip (upload, read back, delete) with a tiny test file, for the KOIN team's
 * "Test file storage" button. Returns what happened in plain words; never shows the keys.
 */
export async function checkStorage(): Promise<{ ok: boolean; message: string }> {
  if (!store()) return { ok: false, message: "File storage isn't set up: one or more of the STORAGE_* settings is missing in Vercel." };
  const key = `_koin-check/${Date.now()}`;
  const data = new TextEncoder().encode("KOIN storage check") as Uint8Array<ArrayBuffer>;
  try {
    await putObject(key, data, "text/plain");
    const back = await getObject(key);
    await deleteObject(key);
    if (!back || new TextDecoder().decode(back) !== "KOIN storage check") return { ok: false, message: "The test file went up but didn't come back the same. Check the bucket name." };
    return { ok: true, message: "File storage works: a test file went up, came back and was deleted. New pictures now go to the bucket." };
  } catch (e) {
    return { ok: false, message: `File storage didn't work: ${e instanceof Error ? e.message : String(e)}` };
  }
}
