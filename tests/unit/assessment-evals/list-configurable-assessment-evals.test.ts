import { describe, expect, test } from "vitest";
import { ASSESSMENT_EVALS_AVAILABLE } from "@/lib/constants/assessment-evals";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { listConfigurableAssessmentEvals } from "@/lib/helpers/assessment-evals/list-configurable-assessment-evals";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listConfigurableAssessmentEvals", () => {
  test("offers observed workflow on a recorded timed setup", () => {
    expect(
      listConfigurableAssessmentEvals({ format: AssessmentFormat.Timed, screenRecordingRequired: true }),
    ).toEqual(ASSESSMENT_EVALS_AVAILABLE);
  });

  test.each([
    { format: AssessmentFormat.Timed, screenRecordingRequired: false },
    { format: AssessmentFormat.TakeHome, screenRecordingRequired: true },
    { format: AssessmentFormat.TakeHome, screenRecordingRequired: false },
  ])("hides observed workflow on a $format setup recorded: $screenRecordingRequired", (setup) => {
    const configurable = listConfigurableAssessmentEvals(setup);
    expect(configurable).not.toContain(AssessmentEval.ObservedWorkflow);
    expect(configurable).toHaveLength(ASSESSMENT_EVALS_AVAILABLE.length - 1);
  });
});
