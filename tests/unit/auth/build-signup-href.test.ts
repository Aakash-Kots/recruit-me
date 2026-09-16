import { describe, expect, test } from "vitest";
import { AuthAudience } from "@/lib/enums/auth";
import { AppRoute } from "@/lib/enums/routes";
import { buildSignupHref } from "@/lib/helpers/auth/build-signup-href";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildSignupHref", () => {
  test("carries only the audience when the callback path is the dashboard default", () => {
    expect(
      buildSignupHref({
        callbackPath: AppRoute.Dashboard,
        audience: AuthAudience.Company,
      }),
    ).toBe("/signup?as=company");
    expect(
      buildSignupHref({
        callbackPath: AppRoute.Dashboard,
        audience: AuthAudience.Candidate,
      }),
    ).toBe("/signup?as=candidate");
  });

  test("carries a non-default callback path alongside the audience", () => {
    expect(
      buildSignupHref({
        callbackPath: "/org/invitations/abc",
        audience: AuthAudience.Company,
      }),
    ).toBe("/signup?callbackURL=%2Forg%2Finvitations%2Fabc&as=company");
  });

  test("round-trips through URL parsing to the same callback and audience", () => {
    const href = buildSignupHref({
      callbackPath: "/org/join/token-1",
      audience: AuthAudience.Candidate,
    });
    const url = new URL(href, "http://localhost");

    expect(url.pathname).toBe(AppRoute.Signup);
    expect(url.searchParams.get("callbackURL")).toBe("/org/join/token-1");
    expect(url.searchParams.get("as")).toBe(AuthAudience.Candidate);
    expect(href).not.toContain("%25");
  });
});
