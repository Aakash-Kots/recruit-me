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
  test("sets a simulation's timing before its scenario, which needs the time limit", () => {
    expect(
      listAssessmentSetupSteps({
        kind: AssessmentKind.Simulation,
        mode: AssessmentSetupMode.Create,
      }),
    ).toEqual([
      AssessmentSetupStep.Type,
      AssessmentSetupStep.Name,
      AssessmentSetupStep.Timing,
      AssessmentSetupStep.Scenario,
      AssessmentSetupStep.Review,
    ]);
  });

  test("gives a coding task a brief and no scenario step", () => {
    const steps = listAssessmentSetupSteps({
      kind: AssessmentKind.Code,
      mode: AssessmentSetupMode.Create,
    });
    expect(steps).toContain(AssessmentSetupStep.Brief);
    expect(steps).not.toContain(AssessmentSetupStep.Scenario);
  });

  test.each(Object.values(AssessmentKind))(
    "edits everything but the type of a %s",
    (kind) => {
      expect(
        listAssessmentSetupSteps({ kind, mode: AssessmentSetupMode.Edit }),
      ).toEqual(
        ASSESSMENT_KIND_POLICIES[kind].setupSteps.filter(
          (step) => step !== AssessmentSetupStep.Type,
        ),
      );
    },
  );

  test("edits a simulation's name, timing and scenario", () => {
    expect(
      listAssessmentSetupSteps({
        kind: AssessmentKind.Simulation,
        mode: AssessmentSetupMode.Edit,
      }),
    ).toEqual([
      AssessmentSetupStep.Name,
      AssessmentSetupStep.Timing,
      AssessmentSetupStep.Scenario,
      AssessmentSetupStep.Review,
    ]);
  });
});
