import { describe, expect, test, vi } from "vitest";

// A deterministic 32-byte key, base64-encoded, so the crypto module's boot-time
// length check passes without depending on a real environment secret.
vi.mock("@/env", () => ({
  env: { INTEGRATION_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64") },
}));

const { encryptSecret, decryptSecret } = await import(
  "@/server/lib/crypto/encrypt-secret"
);

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("encryptSecret / decryptSecret", () => {
  test("a sealed secret round-trips back to its plaintext", () => {
    const plaintext = "sk-ant-oat01-abcdefghijklmnopqrstuvwxyz";

    expect(decryptSecret(encryptSecret(plaintext))).toBe(plaintext);
  });

  test("the same plaintext seals differently each time, from a fresh IV", () => {
    expect(encryptSecret("the same secret")).not.toBe(
      encryptSecret("the same secret"),
    );
  });

  test("a sealed value carries the current version prefix", () => {
    expect(encryptSecret("x").startsWith("v1.")).toBe(true);
  });

  test("a tampered auth tag is rejected rather than decrypted", () => {
    const [version, iv, ciphertext, tag] = encryptSecret("private").split(".");
    const firstChar = tag?.[0] ?? "";
    const tampered = [
      version,
      iv,
      ciphertext,
      `${firstChar === "A" ? "B" : "A"}${tag?.slice(1) ?? ""}`,
    ].join(".");

    expect(() => decryptSecret(tampered)).toThrow();
  });

  test("a value sealed under an unknown version is refused", () => {
    const forged = encryptSecret("private").replace(/^v1\./, "v2.");

    expect(() => decryptSecret(forged)).toThrow(/version/i);
  });
});
