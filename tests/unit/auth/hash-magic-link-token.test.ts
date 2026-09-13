import { describe, expect, test } from "vitest";
import { hashMagicLinkToken } from "@/lib/helpers/auth/hash-magic-link-token";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("hashMagicLinkToken", () => {
  test("matches the known SHA-256 base64url vector for 'abc'", async () => {
    expect(await hashMagicLinkToken("abc")).toBe(
      "ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0",
    );
  });

  test("never contains padding or the standard base64 alphabet's special characters", async () => {
    const hash = await hashMagicLinkToken("some-magic-link-token");

    expect(hash).not.toContain("=");
    expect(hash).not.toContain("+");
    expect(hash).not.toContain("/");
  });

  test("is deterministic for the same token", async () => {
    const first = await hashMagicLinkToken("repeatable-token");
    const second = await hashMagicLinkToken("repeatable-token");

    expect(first).toBe(second);
  });

  test("differs between different tokens", async () => {
    const first = await hashMagicLinkToken("token-one");
    const second = await hashMagicLinkToken("token-two");

    expect(first).not.toBe(second);
  });
});
