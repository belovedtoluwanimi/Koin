import { afterEach, describe, expect, it, vi } from "vitest";
import { WhatsAppCloudProvider } from "@/server/integrations/whatsapp";
import { whatsappText } from "@/server/services/announcements";

const calls: { url: string; body: Record<string, unknown> }[] = [];
function mockGraph(responses: { ok: boolean; json: unknown }[]) {
  calls.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: { body: string }) => {
      calls.push({ url, body: JSON.parse(init.body) });
      const r = responses.shift()!;
      return { ok: r.ok, status: r.ok ? 200 : 400, json: async () => r.json } as Response;
    }),
  );
}
afterEach(() => vi.unstubAllGlobals());

describe("WhatsApp announcements", () => {
  it("sends a picture with the announcement as its caption", async () => {
    mockGraph([{ ok: true, json: { messages: [{ id: "wamid.1" }] } }]);
    const p = new WhatsAppCloudProvider({ accessToken: "t", phoneNumberId: "123" });
    const r = await p.send({ to: "+234 803 111 0001", body: "*Hello*", imageUrl: "https://koin.example/api/files/abc" });
    expect(r).toMatchObject({ ok: true, providerMessageId: "wamid.1" });
    expect(calls[0]!.body).toMatchObject({ to: "2348031110001", type: "image", image: { link: "https://koin.example/api/files/abc", caption: "*Hello*" } });
  });

  it("falls back to the approved template (with the text and its link) outside the 24-hour window", async () => {
    mockGraph([
      { ok: false, json: { error: { code: 131047 } } },
      { ok: true, json: { messages: [{ id: "wamid.2" }] } },
    ]);
    const p = new WhatsAppCloudProvider({ accessToken: "t", phoneNumberId: "123", templateName: "church_update", templateLanguage: "en" });
    const r = await p.send({ to: "2348031110001", body: "News https://koin.example/c/x/a/1", imageUrl: "https://koin.example/api/files/abc" });
    expect(r.ok).toBe(true);
    expect(calls[1]!.body).toMatchObject({ type: "template", template: { name: "church_update" } });
  });

  it("sends long announcements as text, since picture captions stop at 1024 characters", async () => {
    mockGraph([{ ok: true, json: { messages: [{ id: "wamid.3" }] } }]);
    const p = new WhatsAppCloudProvider({ accessToken: "t", phoneNumberId: "123" });
    await p.send({ to: "2348031110001", body: "x".repeat(1500), imageUrl: "https://koin.example/api/files/abc" });
    expect(calls[0]!.body).toMatchObject({ type: "text" });
  });

  it("builds the WhatsApp text: bold title, message, button link, then the announcement page", () => {
    expect(whatsappText({ title: "Sunday", body: "Come early.", linkUrl: "https://x.example", linkLabel: "Register" }, "https://koin.example/c/g/a/1")).toBe(
      "*Sunday*\n\nCome early.\n\nRegister: https://x.example\n\nhttps://koin.example/c/g/a/1",
    );
  });
});
