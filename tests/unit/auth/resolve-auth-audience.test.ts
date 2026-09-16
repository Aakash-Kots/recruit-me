import { describe, expect, test } from "vitest";
import { AuthAudience } from "@/lib/enums/auth";
import { resolveAuthAudience } from "@/lib/helpers/auth/resolve-auth-audience";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveAuthAudience", () => {
  test("narrows each known value to its audience", () => {
    expect(resolveAuthAudience("candidate")).toBe(AuthAudience.Candidate);
    expect(resolveAuthAudience("company")).toBe(AuthAudience.Company);
  });

  test("returns null when the param is absent", () => {
    expect(resolveAuthAudience(undefined)).toBeNull();
  });

  test("returns null for an unknown or differently cased value", () => {
    expect(resolveAuthAudience("nonsense")).toBeNull();
    expect(resolveAuthAudience("Company")).toBeNull();
    expect(resolveAuthAudience("")).toBeNull();
  });
});
