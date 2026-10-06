import { describe, expect, test } from "vitest";
import { ASSESSMENT_KIND_POLICIES } from "@/lib/constants/assessment-kinds";
import { AssessmentRecordingStream } from "@/lib/enums/assessment-recordings";
import {
  AssessmentKind,
  AssessmentSetupMode,
  AssessmentSetupStep,
  CodeTaskType,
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

  test("pins no evals on a simulation, so its recording never reaches a model", () => {
    expect(ASSESSMENT_KIND_POLICIES[AssessmentKind.Simulation].evals).toEqual(
      [],
    );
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
        codeTaskType: null,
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
      codeTaskType: null,
    });
    expect(steps).toContain(AssessmentSetupStep.Brief);
    expect(steps).not.toContain(AssessmentSetupStep.Scenario);
  });

  test.each(Object.values(AssessmentKind))(
    "edits everything but the type pickers of a %s",
    (kind) => {
      expect(
        listAssessmentSetupSteps({
          kind,
          mode: AssessmentSetupMode.Edit,
          codeTaskType: CodeTaskType.BugFix,
        }),
      ).toEqual(
        ASSESSMENT_KIND_POLICIES[kind].setupSteps.filter(
          (step) =>
            step !== AssessmentSetupStep.Type &&
            step !== AssessmentSetupStep.TaskType,
        ),
      );
    },
  );

  test("edits a simulation's name, timing and scenario", () => {
    expect(
      listAssessmentSetupSteps({
        kind: AssessmentKind.Simulation,
        mode: AssessmentSetupMode.Edit,
        codeTaskType: null,
      }),
    ).toEqual([
      AssessmentSetupStep.Name,
      AssessmentSetupStep.Timing,
      AssessmentSetupStep.Scenario,
      AssessmentSetupStep.Review,
    ]);
  });

  test("asks a new coding task its task type right after its kind", () => {
    expect(
      listAssessmentSetupSteps({
        kind: AssessmentKind.Code,
        mode: AssessmentSetupMode.Create,
        codeTaskType: null,
      }).slice(0, 3),
    ).toEqual([
      AssessmentSetupStep.Type,
      AssessmentSetupStep.TaskType,
      AssessmentSetupStep.Name,
    ]);
  });

  test.each([null, CodeTaskType.General])(
    "skips the reference for a %s task, which has none",
    (codeTaskType) => {
      expect(
        listAssessmentSetupSteps({
          kind: AssessmentKind.Code,
          mode: AssessmentSetupMode.Create,
          codeTaskType,
        }),
      ).not.toContain(AssessmentSetupStep.Reference);
    },
  );

  test("asks for a typed task's reference between its brief and criteria", () => {
    const steps = listAssessmentSetupSteps({
      kind: AssessmentKind.Code,
      mode: AssessmentSetupMode.Create,
      codeTaskType: CodeTaskType.Refactor,
    });
    const briefIndex = steps.indexOf(AssessmentSetupStep.Brief);
    expect(steps.slice(briefIndex, briefIndex + 3)).toEqual([
      AssessmentSetupStep.Brief,
      AssessmentSetupStep.Reference,
      AssessmentSetupStep.Criteria,
    ]);
  });
});
