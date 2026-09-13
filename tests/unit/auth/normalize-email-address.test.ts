import { describe, expect, test } from "vitest";
import { normalizeEmailAddress } from "@/lib/helpers/auth/normalize-email-address";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("normalizeEmailAddress", () => {
  test("lowercases mixed-case addresses", () => {
    expect(normalizeEmailAddress("Ada@Lovelace.DEV")).toBe("ada@lovelace.dev");
  });

  test("trims surrounding whitespace", () => {
    expect(normalizeEmailAddress("  ada@lovelace.dev  ")).toBe(
      "ada@lovelace.dev",
    );
  });

  test("leaves an already-normalized address unchanged", () => {
    expect(normalizeEmailAddress("ada@lovelace.dev")).toBe("ada@lovelace.dev");
  });
});
