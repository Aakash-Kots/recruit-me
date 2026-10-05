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
      resolveEnvironmentDisclosureVersion({
        environment: AssessmentEnvironment.Local,
        screenRecordingRequired: false,
      }),
    ).toBe(AssessmentDisclosureVersion.V1);
  });

  test("a workbench assessment is accepted under the workbench disclosure", () => {
    expect(
      resolveEnvironmentDisclosureVersion({
        environment: AssessmentEnvironment.Workbench,
        screenRecordingRequired: false,
      }),
    ).toBe(AssessmentDisclosureVersion.V2);
  });

  test("an own-harness assessment is accepted under the own-harness disclosure", () => {
    expect(
      resolveEnvironmentDisclosureVersion({
        environment: AssessmentEnvironment.OwnHarness,
        screenRecordingRequired: false,
      }),
    ).toBe(AssessmentDisclosureVersion.V9);
  });

  test("a recorded own-harness assessment is accepted under the disclosure that shares the screen", () => {
    expect(
      resolveEnvironmentDisclosureVersion({
        environment: AssessmentEnvironment.OwnHarness,
        screenRecordingRequired: true,
      }),
    ).toBe(AssessmentDisclosureVersion.V10);
  });
});
