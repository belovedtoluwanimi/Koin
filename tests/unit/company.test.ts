import { describe, expect, it } from "vitest";
import { internationalPhone } from "@/lib/company";

describe("internationalPhone", () => {
  it("adds +234 to Nigerian local numbers so the WhatsApp link works", () => {
    expect(internationalPhone("09134709682")).toBe("+2349134709682");
    expect(internationalPhone("0913 470 9682")).toBe("+2349134709682");
  });
  it("keeps numbers that already have a country code", () => {
    expect(internationalPhone("+234 913 470 9682")).toBe("+2349134709682");
    expect(internationalPhone("2349134709682")).toBe("+2349134709682");
    expect(internationalPhone("+44 20 7946 0958")).toBe("+442079460958");
  });
  it("is empty when nothing is set", () => {
    expect(internationalPhone("")).toBe("");
  });
});
