import { describe, expect, test } from "vitest";
import { SuccessCriterionPriority } from "@/lib/enums/success-criteria";
import { toRoleAssessmentSuccessCriteria } from "@/lib/helpers/assessments/to-role-assessment-success-criteria";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toRoleAssessmentSuccessCriteria", () => {
  test("drops blank rows, trims text and strips row keys", () => {
    expect(
      toRoleAssessmentSuccessCriteria([
        {
          key: "a",
          text: "  Charges are idempotent. ",
          priority: SuccessCriterionPriority.Must,
        },
        { key: "b", text: "   ", priority: SuccessCriterionPriority.Should },
        {
          key: "c",
          text: "Lists paginate.",
          priority: SuccessCriterionPriority.Nice,
        },
      ]),
    ).toEqual([
      {
        text: "Charges are idempotent.",
        priority: SuccessCriterionPriority.Must,
      },
      { text: "Lists paginate.", priority: SuccessCriterionPriority.Nice },
    ]);
  });
});
