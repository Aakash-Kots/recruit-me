import { randomBytes } from "node:crypto";
import { describe, expect, test, vi } from "vitest";

const ENCRYPTION_KEY = randomBytes(32).toString("base64");

vi.mock("@/env", () => ({
  env: { INTEGRATION_ENCRYPTION_KEY: ENCRYPTION_KEY },
}));

const { openSecret, sealSecret } = await import("@/server/crypto/seal-secret");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("sealSecret", () => {
  test("a sealed credential round-trips", () => {
    expect(openSecret(sealSecret("cal_live_abc123"))).toBe("cal_live_abc123");
  });

  test("the sealed form does not contain the plaintext", () => {
    const sealed = sealSecret("cal_live_abc123");

    expect(sealed).not.toContain("cal_live_abc123");
    expect(Buffer.from(sealed, "base64").toString("utf8")).not.toContain(
      "cal_live_abc123",
    );
  });

  // A fresh nonce per call, so two workspaces pasting the same key do not
  // produce the same ciphertext and reveal that they match.
  test("sealing the same value twice produces different ciphertext", () => {
    expect(sealSecret("cal_live_abc123")).not.toBe(sealSecret("cal_live_abc123"));
  });

  test("round-trips a value with multi-byte characters", () => {
    expect(openSecret(sealSecret("clé—ünïcode"))).toBe("clé—ünïcode");
  });
});

describe("openSecret", () => {
  // GCM authenticates, so a tampered value throws rather than decrypting to
  // plausible junk the caller would go on to send to Cal.com.
  test("rejects a credential whose ciphertext was edited", () => {
    const raw = Buffer.from(sealSecret("cal_live_abc123"), "base64");
    raw[20] = raw[20] === undefined ? 0 : raw[20] ^ 0xff;

    expect(() => openSecret(raw.toString("base64"))).toThrow();
  });

  test("rejects a credential whose auth tag was edited", () => {
    const raw = Buffer.from(sealSecret("cal_live_abc123"), "base64");
    const last = raw.length - 1;
    raw[last] = raw[last] === undefined ? 0 : raw[last] ^ 0xff;

    expect(() => openSecret(raw.toString("base64"))).toThrow();
  });

  test("rejects a value too short to hold a nonce and a tag", () => {
    expect(() => openSecret(randomBytes(12).toString("base64"))).toThrow();
  });

  test("rejects an empty value", () => {
    expect(() => openSecret("")).toThrow();
  });
});
