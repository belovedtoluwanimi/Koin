import { describe, expect, it } from "vitest";
import { safeNext } from "@/server/action";
import { textToHtml } from "@/server/email";

describe("safeNext", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/w/grace/people?x=1")).toBe("/w/grace/people?x=1");
  });
  it.each(["https://evil.example", "//evil.example", "/\\evil.example", "/\\/evil.example", "/x\\y", "/ok\n/evil", "", null, undefined, "javascript:alert(1)"])("refuses %j", (next) => {
    expect(safeNext(next as string, "/app")).toBe("/app");
  });
});

describe("textToHtml", () => {
  it("escapes markup and quotes", () => {
    const html = textToHtml(`<b>hi</b> "quoted" 'single'`);
    expect(html).not.toContain("<b>");
    expect(html).toContain("&quot;quoted&quot;");
    expect(html).toContain("&#39;single&#39;");
  });
  it("links stop before an escaped quote, so nothing escapes the href", () => {
    const html = textToHtml(`Visit https://koin.app/x"onmouseover="alert(1) now`);
    const href = html.match(/href="([^"]*)"/)?.[1];
    expect(href).toBe("https://koin.app/x");
    expect(html).not.toMatch(/"\s*onmouseover=/);
  });
  it("keeps query strings with &", () => {
    expect(textToHtml("https://koin.app/a?b=1&c=2")).toContain('href="https://koin.app/a?b=1&amp;c=2"');
  });
});
