import { describe, expect, test } from "vitest";
import {
  AssessmentDisclosureVersion,
  AssessmentEnvironment,
} from "@/lib/enums/assessments";
import { resolveEnvironmentDisclosureVersion } from "@/lib/helpers/assessments/resolve-environment-disclosure-version";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveEnvironmentDisclosureVersion", () => {
  test("a local assessment is accepted under the original disclosure", () => {
    expect(
      resolveEnvironmentDisclosureVersion(AssessmentEnvironment.Local),
    ).toBe(AssessmentDisclosureVersion.V1);
  });

  test("a workbench assessment is accepted under the workbench disclosure", () => {
    expect(
      resolveEnvironmentDisclosureVersion(AssessmentEnvironment.Workbench),
    ).toBe(AssessmentDisclosureVersion.V2);
  });

  test("an own-harness assessment is accepted under the own-harness disclosure", () => {
    expect(
      resolveEnvironmentDisclosureVersion(AssessmentEnvironment.OwnHarness),
    ).toBe(AssessmentDisclosureVersion.V7);
  });
});
