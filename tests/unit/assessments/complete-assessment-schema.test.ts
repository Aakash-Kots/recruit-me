import { describe, expect, test } from "vitest";
import { completeAssessmentSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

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
