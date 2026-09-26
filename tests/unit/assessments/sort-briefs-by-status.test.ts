import { describe, expect, test } from "vitest";
import {
  AssessmentBriefStatus,
  AssessmentEnvironment,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { sortBriefsByStatus } from "@/lib/helpers/assessments/sort-briefs-by-status";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

function buildBrief(
  id: string,
  status: AssessmentBriefStatus,
): AssessmentBriefSummary {
  return {
    id,
    title: `Brief ${id}`,
    status,
    expectedHours: 4,
    deadlineDays: 7,
    stackTags: [],
    templateRepositoryFullName: null,
    environment: AssessmentEnvironment.Local,
    format: AssessmentFormat.TakeHome,
    timeLimitMinutes: null,
    startWindowHours: null,
    enabledEvals: [AssessmentEval.CodeQuality],
    version: 1,
    criterionCount: 5,
    firstIssuedAt: null,
    updatedAt: new Date("2026-09-12T12:00:00Z"),
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("sortBriefsByStatus", () => {
  test("orders active, then draft, then archived", () => {
    const sorted = sortBriefsByStatus([
      buildBrief("a", AssessmentBriefStatus.Archived),
      buildBrief("b", AssessmentBriefStatus.Draft),
      buildBrief("c", AssessmentBriefStatus.Active),
    ]);

    expect(sorted.map((brief) => brief.id)).toEqual(["c", "b", "a"]);
  });

  test("keeps the given order within a status", () => {
    const sorted = sortBriefsByStatus([
      buildBrief("draft-1", AssessmentBriefStatus.Draft),
      buildBrief("active-1", AssessmentBriefStatus.Active),
      buildBrief("draft-2", AssessmentBriefStatus.Draft),
      buildBrief("active-2", AssessmentBriefStatus.Active),
    ]);

    expect(sorted.map((brief) => brief.id)).toEqual([
      "active-1",
      "active-2",
      "draft-1",
      "draft-2",
    ]);
  });

  test("leaves the input untouched", () => {
    const briefs = [
      buildBrief("a", AssessmentBriefStatus.Archived),
      buildBrief("b", AssessmentBriefStatus.Active),
    ];

    sortBriefsByStatus(briefs);

    expect(briefs.map((brief) => brief.id)).toEqual(["a", "b"]);
  });

  test("returns an empty list for no briefs", () => {
    expect(sortBriefsByStatus([])).toEqual([]);
  });
});
