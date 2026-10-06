import { describe, expect, test } from "vitest";
import { ROLE_ASSESSMENT_DEFAULT_SETTINGS } from "@/lib/constants/assessments";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { normalizeLegacyEvalList } from "@/lib/helpers/assessment-evals/normalize-legacy-eval-list";
import {
  roleAssessmentSettingsSchema,
  updateRoleAssessmentInputSchema,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("normalizeLegacyEvalList", () => {
  test("renames code_quality to code and drops the retired evals, in order", () => {
    expect(
      normalizeLegacyEvalList([
        "runnability",
        "code_quality",
        "observed_workflow",
        AssessmentEval.Steering,
      ]),
    ).toEqual([AssessmentEval.Code, AssessmentEval.Steering]);
  });

  test("renames ai_collaboration to steering and drops engineering_process", () => {
    expect(
      normalizeLegacyEvalList([
        "code",
        "ai_collaboration",
        "engineering_process",
      ]),
    ).toEqual([AssessmentEval.Code, AssessmentEval.Steering]);
  });

  test("passes unknown values and non-lists through for the schema to judge", () => {
    expect(normalizeLegacyEvalList(["vibes", 3])).toEqual(["vibes", 3]);
    expect(normalizeLegacyEvalList(null)).toBeNull();
  });
});

describe("legacy eval lists in stored copilot payloads", () => {
  test("still parse as role assessment settings", () => {
    const parsed = roleAssessmentSettingsSchema.safeParse({
      ...ROLE_ASSESSMENT_DEFAULT_SETTINGS,
      enabledEvals: ["code_quality", "runnability"],
    });
    expect(parsed.success && parsed.data.enabledEvals).toEqual([
      AssessmentEval.Code,
    ]);
  });

  test("still parse as an update proposal's list, which keeps null and rejects unknown evals", () => {
    const enabledEvalsSchema =
      updateRoleAssessmentInputSchema.shape.enabledEvals;
    const parsed = enabledEvalsSchema.safeParse([
      "code_quality",
      "observed_workflow",
    ]);
    expect(parsed.success && parsed.data).toEqual([AssessmentEval.Code]);
    expect(enabledEvalsSchema.safeParse(null).success).toBe(true);
    expect(enabledEvalsSchema.safeParse(["vibes"]).success).toBe(false);
  });
});
