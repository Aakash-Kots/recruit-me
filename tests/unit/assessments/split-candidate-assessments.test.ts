import { describe, expect, test } from "vitest";
import {
  AssessmentFormat,
  AssessmentKind,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { splitCandidateAssessments } from "@/lib/helpers/assessments/split-candidate-assessments";
import type { AssessmentCandidateSummary } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** One assessment in a given status; nothing else about it changes the split. */
function buildAssessment(
  id: string,
  status: AssessmentStatus,
): AssessmentCandidateSummary {
  return {
    id,
    status,
    workspaceName: "Acme",
    briefTitle: "Build a rate limiter",
    kind: AssessmentKind.Code,
    format: AssessmentFormat.TakeHome,
    timeLimitMinutes: null,
    dueAt: null,
    startBy: null,
    isOverdue: false,
    invitedAt: new Date("2026-09-01T10:00:00Z"),
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("splitCandidateAssessments", () => {
  test("files every live status under open", () => {
    const groups = splitCandidateAssessments([
      buildAssessment("invited", AssessmentStatus.Invited),
      buildAssessment("accepted", AssessmentStatus.Accepted),
      buildAssessment("in-progress", AssessmentStatus.InProgress),
      buildAssessment("submitted", AssessmentStatus.Submitted),
    ]);

    expect(groups.open.map((assessment) => assessment.id)).toEqual([
      "invited",
      "accepted",
      "in-progress",
      "submitted",
    ]);
    expect(groups.closed).toEqual([]);
  });

  test("files every terminal status under closed", () => {
    const groups = splitCandidateAssessments([
      buildAssessment("completed", AssessmentStatus.Completed),
      buildAssessment("declined", AssessmentStatus.Declined),
      buildAssessment("expired", AssessmentStatus.Expired),
      buildAssessment("cancelled", AssessmentStatus.Cancelled),
    ]);

    expect(groups.open).toEqual([]);
    expect(groups.closed.map((assessment) => assessment.id)).toEqual([
      "completed",
      "declined",
      "expired",
      "cancelled",
    ]);
  });

  test("keeps the order the assessments arrived in within each group", () => {
    const groups = splitCandidateAssessments([
      buildAssessment("first-open", AssessmentStatus.InProgress),
      buildAssessment("first-closed", AssessmentStatus.Completed),
      buildAssessment("second-open", AssessmentStatus.Invited),
      buildAssessment("second-closed", AssessmentStatus.Declined),
    ]);

    expect(groups.open.map((assessment) => assessment.id)).toEqual([
      "first-open",
      "second-open",
    ]);
    expect(groups.closed.map((assessment) => assessment.id)).toEqual([
      "first-closed",
      "second-closed",
    ]);
  });

  test("returns two empty groups for no assessments", () => {
    expect(splitCandidateAssessments([])).toEqual({ open: [], closed: [] });
  });
});
