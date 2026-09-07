import { describe, expect, test } from "vitest";
import {
  ASSESSMENT_HUMAN_REVIEW_COMMENT_MAX_CHARACTERS,
  ASSESSMENT_RUBRIC_MAX_CRITERIA,
} from "@/lib/constants/assessments";
import {
  completeAssessmentSchema,
  humanReviewScoreSchema,
  saveHumanReviewSchema,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SCORE = { criterionId: "correctness", score: 3, comment: null };

function scoreSheet(length: number) {
  return Array.from({ length }, (_unused, index) => ({
    ...SCORE,
    criterionId: `criterion-${index}`,
  }));
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("humanReviewScoreSchema", () => {
  test.each([[1], [3], [5]])("accepts a score of %i", (score) => {
    expect(humanReviewScoreSchema.parse({ ...SCORE, score }).score).toBe(score);
  });

  test("accepts a null score, which clears a criterion", () => {
    expect(humanReviewScoreSchema.parse({ ...SCORE, score: null }).score).toBeNull();
  });

  test.each([[0], [6], [2.5], [-1]])("rejects a score of %s", (score) => {
    expect(() => humanReviewScoreSchema.parse({ ...SCORE, score })).toThrow();
  });

  test("rejects an empty criterion id", () => {
    expect(() =>
      humanReviewScoreSchema.parse({ ...SCORE, criterionId: "" }),
    ).toThrow();
  });

  test("rejects a comment past the limit", () => {
    expect(() =>
      humanReviewScoreSchema.parse({
        ...SCORE,
        comment: "x".repeat(ASSESSMENT_HUMAN_REVIEW_COMMENT_MAX_CHARACTERS + 1),
      }),
    ).toThrow();
  });
});

describe("saveHumanReviewSchema", () => {
  test("accepts a whole sheet", () => {
    const parsed = saveHumanReviewSchema.parse({
      organizationId: "org",
      assessmentId: "assessment",
      scores: scoreSheet(3),
    });

    expect(parsed.scores).toHaveLength(3);
  });

  test("rejects a sheet with no scores at all", () => {
    expect(() =>
      saveHumanReviewSchema.parse({
        organizationId: "org",
        assessmentId: "assessment",
        scores: [],
      }),
    ).toThrow();
  });

  test("rejects more scores than a rubric can have criteria", () => {
    expect(() =>
      saveHumanReviewSchema.parse({
        organizationId: "org",
        assessmentId: "assessment",
        scores: scoreSheet(ASSESSMENT_RUBRIC_MAX_CRITERIA + 1),
      }),
    ).toThrow();
  });
});

describe("completeAssessmentSchema", () => {
  test("accepts completing without moving the lead", () => {
    expect(
      completeAssessmentSchema.parse({
        organizationId: "org",
        assessmentId: "assessment",
        toStageId: null,
      }).toStageId,
    ).toBeNull();
  });

  test("accepts completing with a stage move", () => {
    expect(
      completeAssessmentSchema.parse({
        organizationId: "org",
        assessmentId: "assessment",
        toStageId: "stage",
      }).toStageId,
    ).toBe("stage");
  });

  test("rejects an empty stage id, which is neither a stage nor a decision", () => {
    expect(() =>
      completeAssessmentSchema.parse({
        organizationId: "org",
        assessmentId: "assessment",
        toStageId: "",
      }),
    ).toThrow();
  });
});
