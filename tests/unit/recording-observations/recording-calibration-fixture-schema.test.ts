import { describe, expect, test } from "vitest";
import { ObservedWorkflowDimension } from "@/lib/enums/assessment-evals";
import { recordingCalibrationFixtureSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const FIXTURE = { assessmentId: "asm_1", decisions: [], activities: [] };

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("recordingCalibrationFixtureSchema", () => {
  test("accepts a fixture with no expected levels", () => {
    expect(recordingCalibrationFixtureSchema.safeParse(FIXTURE).success).toBe(true);
  });

  test("accepts a band for some dimensions only", () => {
    const banded = {
      ...FIXTURE,
      expectedLevels: { [ObservedWorkflowDimension.AgentOversight]: { min: 2, max: 3 } },
    };
    expect(recordingCalibrationFixtureSchema.safeParse(banded).success).toBe(true);
  });

  test("rejects a band outside the level scale or an unknown dimension", () => {
    expect(
      recordingCalibrationFixtureSchema.safeParse({
        ...FIXTURE,
        expectedLevels: { [ObservedWorkflowDimension.AgentOversight]: { min: 0, max: 6 } },
      }).success,
    ).toBe(false);
    expect(
      recordingCalibrationFixtureSchema.safeParse({
        ...FIXTURE,
        expectedLevels: { vibes: { min: 1, max: 2 } },
      }).success,
    ).toBe(false);
  });
});
