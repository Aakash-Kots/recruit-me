import { describe, expect, test } from "vitest";
import {
  AssessmentBriefStatus,
  AssessmentEnvironment,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { describeBriefMeta } from "@/lib/helpers/assessments/describe-brief-meta";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

// Midday UTC, so the calendar date is the same in every zone the suite runs in.
const BRIEF: AssessmentBriefSummary = {
  id: "brief-1",
  title: "Build a rate-limited job queue",
  status: AssessmentBriefStatus.Active,
  expectedHours: 6,
  deadlineDays: 7,
  stackTags: ["TypeScript"],
  templateRepositoryFullName: null,
  environment: AssessmentEnvironment.Workbench,
  format: AssessmentFormat.TakeHome,
  timeLimitMinutes: null,
  startWindowHours: null,
  enabledEvals: [AssessmentEval.CodeQuality],
  version: 3,
  criterionCount: 5,
  firstIssuedAt: null,
  updatedAt: new Date("2026-09-12T12:00:00Z"),
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describeBriefMeta", () => {
  test("lists hours, days, criteria, environment, version and update date", () => {
    expect(describeBriefMeta(BRIEF)).toEqual([
      "~6h",
      "7 days",
      "5 rubric criteria",
      "Browser workbench",
      "v3",
      "updated Sep 12, 2026",
    ]);
  });

  test("uses the singular for one day and one criterion", () => {
    const meta = describeBriefMeta({
      ...BRIEF,
      deadlineDays: 1,
      criterionCount: 1,
    });

    expect(meta[1]).toBe("1 day");
    expect(meta[2]).toBe("1 rubric criterion");
  });

  test("names the candidate's own machine for local briefs", () => {
    const meta = describeBriefMeta({
      ...BRIEF,
      environment: AssessmentEnvironment.Local,
    });

    expect(meta[3]).toBe("Their own machine");
  });

  test("states a timed brief's limit and start window in place of hours and days", () => {
    const meta = describeBriefMeta({
      ...BRIEF,
      format: AssessmentFormat.Timed,
      timeLimitMinutes: 90,
      startWindowHours: 72,
    });

    expect(meta.slice(0, 2)).toEqual(["90 min timed", "start within 3 days"]);
  });

  test("falls back to the invitation expiry when a timed brief has no window", () => {
    const meta = describeBriefMeta({
      ...BRIEF,
      format: AssessmentFormat.Timed,
      timeLimitMinutes: 60,
      startWindowHours: null,
    });

    expect(meta.slice(0, 2)).toEqual([
      "60 min timed",
      "start before invite expires",
    ]);
  });
});
