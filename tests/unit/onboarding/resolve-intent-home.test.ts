import { describe, expect, test } from "vitest";
import { UserPrimaryIntent } from "@/lib/enums/onboarding";
import { AppRoute } from "@/lib/enums/routes";
import { resolveIntentHome } from "@/lib/helpers/onboarding/resolve-intent-home";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveIntentHome", () => {
  test.each([
    [UserPrimaryIntent.Hiring, AppRoute.OrgRoot],
    [UserPrimaryIntent.Assessment, AppRoute.Assessments],
  ])("sends %s with no callback to its home", (intent, home) => {
    expect(resolveIntentHome({ intent, callbackPath: AppRoute.Welcome })).toBe(
      home,
    );
  });

  test.each([AppRoute.Welcome, AppRoute.Dashboard])(
    "ignores the intent-neutral callback %s",
    (callbackPath) => {
      expect(
        resolveIntentHome({ intent: UserPrimaryIntent.Hiring, callbackPath }),
      ).toBe(AppRoute.OrgRoot);
    },
  );

  test("a real callback beats the intent's home", () => {
    expect(
      resolveIntentHome({
        intent: UserPrimaryIntent.Assessment,
        callbackPath: "/org/acme-co/roles",
      }),
    ).toBe("/org/acme-co/roles");
  });
});
