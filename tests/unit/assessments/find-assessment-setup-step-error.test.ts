import { describe, expect, test } from "vitest";
import { AssessmentSetupStep } from "@/lib/enums/assessments";
import { findAssessmentSetupStepError } from "@/lib/helpers/assessments/find-assessment-setup-step-error";
import type { AssessmentSettingsIssue } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const CODE_STEPS: readonly AssessmentSetupStep[] = [
  AssessmentSetupStep.Name,
  AssessmentSetupStep.Format,
  AssessmentSetupStep.Timing,
  AssessmentSetupStep.Environment,
  AssessmentSetupStep.Evals,
  AssessmentSetupStep.AiKeys,
  AssessmentSetupStep.FollowUp,
  AssessmentSetupStep.Review,
];

const BLANK_QUESTION: AssessmentSettingsIssue = {
  path: ["followUp", "questions", 0, "prompt"],
  message: "Write the question",
};

const MISSING_BUDGET: AssessmentSettingsIssue = {
  path: ["aiBudgetUsd"],
  message: "Set an AI budget",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("findAssessmentSetupStepError", () => {
  test("ignores a later step's problem on an earlier step", () => {
    expect(
      findAssessmentSetupStepError({
        issues: [BLANK_QUESTION],
        step: AssessmentSetupStep.Evals,
        steps: CODE_STEPS,
      }),
    ).toBeNull();
  });

  test("returns the first problem the step edits", () => {
    expect(
      findAssessmentSetupStepError({
        issues: [MISSING_BUDGET, BLANK_QUESTION],
        step: AssessmentSetupStep.FollowUp,
        steps: CODE_STEPS,
      }),
    ).toBe("Write the question");
  });

  test("counts a problem no step in the flow edits on every step", () => {
    expect(
      findAssessmentSetupStepError({
        issues: [MISSING_BUDGET],
        step: AssessmentSetupStep.Timing,
        steps: CODE_STEPS.filter(
          (entry) => entry !== AssessmentSetupStep.AiKeys,
        ),
      }),
    ).toBe("Set an AI budget");
  });

  test("counts a problem with no known field on every step", () => {
    expect(
      findAssessmentSetupStepError({
        issues: [{ path: [], message: "Check the settings" }],
        step: AssessmentSetupStep.Format,
        steps: CODE_STEPS,
      }),
    ).toBe("Check the settings");
  });
});
