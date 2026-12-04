import { describe, expect, it } from "vitest";
import { describeDevice } from "@/lib/device";
import { base32Decode, base32Encode, currentStep, generateBackupCodes, totpCode, verifyTotp } from "@/lib/totp";

// RFC 6238 Appendix B, SHA-1 seed "12345678901234567890".
const SEED = base32Encode(Buffer.from("12345678901234567890"));

describe("TOTP", () => {
  it("matches the RFC 6238 test vectors", () => {
    expect(totpCode(SEED, Math.floor(59 / 30), 8)).toBe("94287082");
    expect(totpCode(SEED, Math.floor(1111111109 / 30), 8)).toBe("07081804");
    expect(totpCode(SEED, Math.floor(1234567890 / 30), 8)).toBe("89005924");
    expect(totpCode(SEED, Math.floor(20000000000 / 30), 8)).toBe("65353130");
  });
  it("round-trips base32", () => {
    expect(base32Decode(SEED).toString()).toBe("12345678901234567890");
  });
  it("accepts the current code and one step of drift, never a reused one", () => {
    const now = 1_700_000_000_000;
    const step = currentStep(now);
    expect(verifyTotp(SEED, totpCode(SEED, step), null, now)).toBe(step);
    expect(verifyTotp(SEED, totpCode(SEED, step - 1), null, now)).toBe(step - 1);
    expect(verifyTotp(SEED, totpCode(SEED, step - 2), null, now)).toBeNull();
    expect(verifyTotp(SEED, totpCode(SEED, step), step, now)).toBeNull();
    expect(verifyTotp(SEED, "12345", null, now)).toBeNull();
  });
  it("makes ten distinct backup codes", () => {
    const codes = generateBackupCodes();
    expect(new Set(codes).size).toBe(10);
    expect(codes[0]).toMatch(/^[a-z0-9]{4}-[a-z0-9]{4}$/);
  });
});

describe("describeDevice", () => {
  it("names common browsers and systems", () => {
    expect(describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36")).toBe("Chrome on Windows");
    expect(describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")).toBe("Safari on iPhone");
    expect(describeDevice("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36")).toBe("Chrome on Android");
    expect(describeDevice(null)).toBe("Unknown device");
  });
});
