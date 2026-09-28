import { describe, expect, test } from "vitest";
import { AppRoute } from "@/lib/enums/routes";
import { resolveSafeCallbackPath } from "@/lib/helpers/auth/resolve-safe-callback-path";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveSafeCallbackPath", () => {
  test.each([
    "//evil.com",
    "/\\evil.com",
    "https://evil.com",
    "javascript:alert(1)",
    "/%2F%2Fevil.com",
    "/path?x=1",
    "/path#x",
    "/login",
    "/signup",
    undefined,
    "",
    "dashboard",
  ])("falls back to the welcome picker for %j", (rawCallbackPath) => {
    expect(resolveSafeCallbackPath(rawCallbackPath)).toBe(AppRoute.Welcome);
  });

  test.each([
    "/dashboard/assessments/3f2b8c1e-9d4a-4e7b-8a6f-2c1d5e9b7a40",
    "/org/acme-co/briefs",
    "/dashboard",
  ])("accepts the safe same-origin path %j", (rawCallbackPath) => {
    expect(resolveSafeCallbackPath(rawCallbackPath)).toBe(rawCallbackPath);
  });
});
