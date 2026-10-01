import { describe, expect, test } from "vitest";
import { ReviewDepth } from "@/lib/enums/recording-observations";
import { recordingCalibrationFixtureSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const FIXTURE = { assessmentId: "asm_1", decisions: [], activities: [] };

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("recordingCalibrationFixtureSchema", () => {
  test("accepts a fixture with nothing labelled", () => {
    expect(recordingCalibrationFixtureSchema.safeParse(FIXTURE).success).toBe(
      true,
    );
  });

  test("accepts a labelled decision read off a clock", () => {
    const labelled = {
      ...FIXTURE,
      decisions: [
        { at: "2026-09-26T09:30:00Z", reviewDepth: ReviewDepth.Read },
      ],
    };
    expect(recordingCalibrationFixtureSchema.safeParse(labelled).success).toBe(
      true,
    );
  });

  test("rejects an unknown review depth", () => {
    expect(
      recordingCalibrationFixtureSchema.safeParse({
        ...FIXTURE,
        decisions: [{ at: "2026-09-26T09:30:00Z", reviewDepth: "vibes" }],
      }).success,
    ).toBe(false);
  });
});
