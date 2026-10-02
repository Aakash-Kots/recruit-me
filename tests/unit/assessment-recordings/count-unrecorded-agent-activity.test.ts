import { describe, expect, test } from "vitest";
import { countUnrecordedAgentActivity } from "@/lib/helpers/assessment-recordings/count-unrecorded-agent-activity";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STARTED_AT = new Date("2026-10-01T09:00:00.000Z");
const MINUTE_MS = 60_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function at(minute: number): Date {
  return new Date(STARTED_AT.getTime() + minute * MINUTE_MS);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("countUnrecordedAgentActivity", () => {
  test("counts nothing when the recording has no gaps", () => {
    expect(
      countUnrecordedAgentActivity({
        gaps: [],
        promptTimes: [at(5), at(20)],
        editTimes: [at(6)],
      }),
    ).toEqual({ promptCount: 0, editCount: 0 });
  });

  test("counts an instant on a gap's start edge as unrecorded", () => {
    expect(
      countUnrecordedAgentActivity({
        gaps: [{ startedAt: at(10), endedAt: at(20) }],
        promptTimes: [at(10)],
        editTimes: [at(10)],
      }),
    ).toEqual({ promptCount: 1, editCount: 1 });
  });

  test("counts an instant on a gap's end edge as recorded", () => {
    expect(
      countUnrecordedAgentActivity({
        gaps: [{ startedAt: at(10), endedAt: at(20) }],
        promptTimes: [at(20)],
        editTimes: [at(20)],
      }),
    ).toEqual({ promptCount: 0, editCount: 0 });
  });

  test("counts across several gaps and skips what fell between them", () => {
    expect(
      countUnrecordedAgentActivity({
        gaps: [
          { startedAt: at(10), endedAt: at(20) },
          { startedAt: at(40), endedAt: at(50) },
        ],
        promptTimes: [at(5), at(15), at(30), at(45), at(49)],
        editTimes: [at(12), at(35), at(41)],
      }),
    ).toEqual({ promptCount: 3, editCount: 2 });
  });
});
