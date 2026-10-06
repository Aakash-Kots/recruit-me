import { describe, expect, test } from "vitest";
import { ObservedActivity } from "@/lib/enums/recording-observations";
import { recordingCalibrationFixtureSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const FIXTURE = {
  assessmentId: "asm_1",
  activities: [],
  unhookedAgentMoments: [],
  saidAloud: [],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("recordingCalibrationFixtureSchema", () => {
  test("accepts a fixture with nothing labelled", () => {
    expect(recordingCalibrationFixtureSchema.safeParse(FIXTURE).success).toBe(
      true,
    );
  });

  test("accepts labelled activities and moments read off a clock", () => {
    const labelled = {
      ...FIXTURE,
      activities: [
        {
          startedAt: "2026-09-26T09:30:00Z",
          endedAt: "2026-09-26T09:32:00+00:00",
          activity: ObservedActivity.ResearchingWeb,
        },
      ],
      unhookedAgentMoments: [{ at: "2026-09-26T09:31:00Z", tool: "ChatGPT" }],
      saidAloud: [{ at: "2026-09-26T09:31:30Z", quote: "this test is flaky" }],
    };
    expect(recordingCalibrationFixtureSchema.safeParse(labelled).success).toBe(
      true,
    );
  });

  test("rejects an unknown activity", () => {
    expect(
      recordingCalibrationFixtureSchema.safeParse({
        ...FIXTURE,
        activities: [
          {
            startedAt: "2026-09-26T09:30:00Z",
            endedAt: "2026-09-26T09:31:00Z",
            activity: "vibes",
          },
        ],
      }).success,
    ).toBe(false);
  });

  test("rejects a moment with no tool", () => {
    expect(
      recordingCalibrationFixtureSchema.safeParse({
        ...FIXTURE,
        unhookedAgentMoments: [{ at: "2026-09-26T09:30:00Z", tool: "" }],
      }).success,
    ).toBe(false);
  });
});
