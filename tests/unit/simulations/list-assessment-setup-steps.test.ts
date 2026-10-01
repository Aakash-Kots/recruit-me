import { describe, expect, test } from "vitest";
import { ASSESSMENT_KIND_POLICIES } from "@/lib/constants/assessment-kinds";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { AssessmentRecordingStream } from "@/lib/enums/assessment-recordings";
import {
  AssessmentKind,
  AssessmentSetupMode,
  AssessmentSetupStep,
} from "@/lib/enums/assessments";
import { listAssessmentSetupSteps } from "@/lib/helpers/assessments/list-assessment-setup-steps";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("ASSESSMENT_KIND_POLICIES", () => {
  test("has a policy for every kind", () => {
    expect(Object.keys(ASSESSMENT_KIND_POLICIES).sort()).toEqual(
      Object.values(AssessmentKind).sort(),
    );
  });

  test("never lets a simulation pin the eval that sends the recording to a model", () => {
    expect(
      ASSESSMENT_KIND_POLICIES[AssessmentKind.Simulation].evals,
    ).not.toContain(AssessmentEval.ObservedWorkflow);
  });

  test("records a simulation's camera beside its screen, and a coding task's screen alone", () => {
    expect(
      ASSESSMENT_KIND_POLICIES[AssessmentKind.Simulation].workSessionStreams,
    ).toEqual([
      AssessmentRecordingStream.Screen,
      AssessmentRecordingStream.Camera,
    ]);
    expect(
      ASSESSMENT_KIND_POLICIES[AssessmentKind.Code].workSessionStreams,
    ).toEqual([AssessmentRecordingStream.Screen]);
  });

  test("ends every kind's setup on Review", () => {
    for (const kind of Object.values(AssessmentKind)) {
      expect(ASSESSMENT_KIND_POLICIES[kind].setupSteps.at(-1)).toBe(
        AssessmentSetupStep.Review,
      );
    }
  });
});

describe("listAssessmentSetupSteps", () => {
  test("walks a simulation through its type, scenario and timing", () => {
    expect(
      listAssessmentSetupSteps({
        kind: AssessmentKind.Simulation,
        mode: AssessmentSetupMode.Create,
      }),
    ).toEqual([
      AssessmentSetupStep.Type,
      AssessmentSetupStep.Name,
      AssessmentSetupStep.Scenario,
      AssessmentSetupStep.Timing,
      AssessmentSetupStep.Review,
    ]);
  });

  test("gives a coding task no scenario step", () => {
    expect(
      listAssessmentSetupSteps({
        kind: AssessmentKind.Code,
        mode: AssessmentSetupMode.Create,
      }),
    ).not.toContain(AssessmentSetupStep.Scenario);
  });

  test.each(Object.values(AssessmentKind))(
    "skips the type, name and scenario when editing a %s",
    (kind) => {
      const steps = listAssessmentSetupSteps({
        kind,
        mode: AssessmentSetupMode.Edit,
      });
      expect(steps).not.toContain(AssessmentSetupStep.Type);
      expect(steps).not.toContain(AssessmentSetupStep.Name);
      expect(steps).not.toContain(AssessmentSetupStep.Scenario);
      expect(steps.at(-1)).toBe(AssessmentSetupStep.Review);
    },
  );

  test("edits a simulation's timing alone", () => {
    expect(
      listAssessmentSetupSteps({
        kind: AssessmentKind.Simulation,
        mode: AssessmentSetupMode.Edit,
      }),
    ).toEqual([AssessmentSetupStep.Timing, AssessmentSetupStep.Review]);
  });
});
