import { describe, expect, test } from "vitest";
import { OrgOnboardingStep } from "@/lib/enums/onboarding";
import { resolveNextOnboardingRoute } from "@/lib/helpers/onboarding/resolve-next-onboarding-route";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveNextOnboardingRoute", () => {
  test("sends a just-created workspace to the first step", () => {
    expect(resolveNextOnboardingRoute({ slug: "acme", currentStep: null })).toBe(
      "/org/onboarding/acme/company-context",
    );
  });

  test("exits the last step to the workspace overview", () => {
    expect(
      resolveNextOnboardingRoute({
        slug: "acme",
        currentStep: OrgOnboardingStep.CompanyContext,
      }),
    ).toBe("/org/acme");
  });
});
