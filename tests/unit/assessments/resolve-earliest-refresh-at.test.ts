import { describe, expect, test } from "vitest";
import { AssessmentFormat, AssessmentStatus } from "@/lib/enums/assessments";
import { resolveEarliestRefreshAt } from "@/lib/helpers/assessments/resolve-earliest-refresh-at";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NOW = new Date("2026-09-22T15:00:00.000Z");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveEarliestRefreshAt", () => {
  test("picks the soonest instant across the list", () => {
    expect(
      resolveEarliestRefreshAt({
        assessments: [
          {
            status: AssessmentStatus.InProgress,
            format: AssessmentFormat.Timed,
            dueAt: new Date("2026-09-22T16:00:00.000Z"),
            startBy: null,
          },
          {
            status: AssessmentStatus.InProgress,
            format: AssessmentFormat.TakeHome,
            dueAt: new Date("2026-09-22T15:10:00.000Z"),
            startBy: null,
          },
          {
            status: AssessmentStatus.InProgress,
            format: AssessmentFormat.Timed,
            dueAt: new Date("2026-09-22T15:20:00.000Z"),
            startBy: null,
          },
        ],
        now: NOW,
      }),
    ).toEqual(new Date("2026-09-22T15:22:00.000Z"));
  });

  test("is null when no row is due to change", () => {
    expect(
      resolveEarliestRefreshAt({
        assessments: [
          {
            status: AssessmentStatus.Completed,
            format: AssessmentFormat.Timed,
            dueAt: new Date("2026-09-22T14:00:00.000Z"),
            startBy: null,
          },
        ],
        now: NOW,
      }),
    ).toBeNull();
    expect(resolveEarliestRefreshAt({ assessments: [], now: NOW })).toBeNull();
  });
});
