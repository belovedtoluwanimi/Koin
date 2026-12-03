import { describe, expect, it } from "vitest";
import { callingCode, toWhatsAppNumber, whatsAppLink } from "@/lib/phone";

describe("toWhatsAppNumber", () => {
  it("turns Nigerian local numbers into international digits", () => {
    expect(toWhatsAppNumber("0803 123 4567", "Nigeria")).toBe("2348031234567");
    expect(toWhatsAppNumber("08031234567")).toBe("2348031234567");
    expect(toWhatsAppNumber("803-123-4567", "NG")).toBe("2348031234567");
  });
  it("keeps numbers that are already international", () => {
    expect(toWhatsAppNumber("+234 803 123 4567", "Ghana")).toBe("2348031234567");
    expect(toWhatsAppNumber("2348031234567", "Nigeria")).toBe("2348031234567");
    expect(toWhatsAppNumber("00447700900123")).toBe("447700900123");
    expect(toWhatsAppNumber("+44 7700 900123")).toBe("447700900123");
  });
  it("uses the church's country, then its time zone", () => {
    expect(toWhatsAppNumber("024 123 4567", "Ghana")).toBe("233241234567");
    expect(toWhatsAppNumber("0712 345678", null, "Africa/Nairobi")).toBe("254712345678");
    expect(callingCode("United Kingdom")).toBe("44");
    expect(callingCode(null, null)).toBe("234");
  });
  it("rejects things that aren't phone numbers", () => {
    expect(toWhatsAppNumber("")).toBeNull();
    expect(toWhatsAppNumber("12345")).toBeNull();
    expect(toWhatsAppNumber("+0123456789")).toBeNull();
    expect(toWhatsAppNumber("+1234567890123456")).toBeNull();
  });
  it("builds click-to-chat links", () => {
    expect(whatsAppLink("2348031234567", "Hi Ada & family")).toBe("https://wa.me/2348031234567?text=Hi%20Ada%20%26%20family");
  });
});
