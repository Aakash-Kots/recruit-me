import { describe, expect, test } from "vitest";
import {
  AssessmentKind,
  AssessmentSetupChapter,
  AssessmentSetupMode,
  AssessmentSetupStep,
  CodeTaskType,
} from "@/lib/enums/assessments";
import { listAssessmentSetupChapters } from "@/lib/helpers/assessments/list-assessment-setup-chapters";
import { listAssessmentSetupSteps } from "@/lib/helpers/assessments/list-assessment-setup-steps";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listAssessmentSetupChapters", () => {
  test("walks a new coding task through its task type, basics, its brief and criteria, setup and review", () => {
    expect(
      listAssessmentSetupChapters({
        kind: AssessmentKind.Code,
        mode: AssessmentSetupMode.Create,
        codeTaskType: null,
      }),
    ).toEqual([
      {
        chapter: AssessmentSetupChapter.Type,
        steps: [AssessmentSetupStep.Type],
      },
      {
        chapter: AssessmentSetupChapter.Task,
        steps: [AssessmentSetupStep.TaskType],
      },
      {
        chapter: AssessmentSetupChapter.Basics,
        steps: [
          AssessmentSetupStep.Name,
          AssessmentSetupStep.Format,
          AssessmentSetupStep.Timing,
        ],
      },
      {
        chapter: AssessmentSetupChapter.Brief,
        steps: [AssessmentSetupStep.Brief, AssessmentSetupStep.Criteria],
      },
      {
        chapter: AssessmentSetupChapter.Setup,
        steps: [
          AssessmentSetupStep.Environment,
          AssessmentSetupStep.Evals,
          AssessmentSetupStep.AiKeys,
          AssessmentSetupStep.FollowUp,
        ],
      },
      {
        chapter: AssessmentSetupChapter.Review,
        steps: [AssessmentSetupStep.Review],
      },
    ]);
  });

  test("puts a new simulation's scenario on the brief page, after its timing", () => {
    expect(
      listAssessmentSetupChapters({
        kind: AssessmentKind.Simulation,
        mode: AssessmentSetupMode.Create,
        codeTaskType: null,
      }),
    ).toEqual([
      {
        chapter: AssessmentSetupChapter.Type,
        steps: [AssessmentSetupStep.Type],
      },
      {
        chapter: AssessmentSetupChapter.Basics,
        steps: [AssessmentSetupStep.Name, AssessmentSetupStep.Timing],
      },
      {
        chapter: AssessmentSetupChapter.Brief,
        steps: [AssessmentSetupStep.Scenario],
      },
      {
        chapter: AssessmentSetupChapter.Review,
        steps: [AssessmentSetupStep.Review],
      },
    ]);
  });

  test("edits a coding task on every page but the type", () => {
    expect(
      listAssessmentSetupChapters({
        kind: AssessmentKind.Code,
        mode: AssessmentSetupMode.Edit,
        codeTaskType: null,
      }).map((layout) => layout.chapter),
    ).toEqual([
      AssessmentSetupChapter.Basics,
      AssessmentSetupChapter.Brief,
      AssessmentSetupChapter.Setup,
      AssessmentSetupChapter.Review,
    ]);
  });

  test("edits a simulation's name and timing, then its scenario", () => {
    expect(
      listAssessmentSetupChapters({
        kind: AssessmentKind.Simulation,
        mode: AssessmentSetupMode.Edit,
        codeTaskType: null,
      }),
    ).toEqual([
      {
        chapter: AssessmentSetupChapter.Basics,
        steps: [AssessmentSetupStep.Name, AssessmentSetupStep.Timing],
      },
      {
        chapter: AssessmentSetupChapter.Brief,
        steps: [AssessmentSetupStep.Scenario],
      },
      {
        chapter: AssessmentSetupChapter.Review,
        steps: [AssessmentSetupStep.Review],
      },
    ]);
  });

  test("puts a typed task's reference on the brief page, between brief and criteria", () => {
    expect(
      listAssessmentSetupChapters({
        kind: AssessmentKind.Code,
        mode: AssessmentSetupMode.Edit,
        codeTaskType: CodeTaskType.BugFix,
      }).find((layout) => layout.chapter === AssessmentSetupChapter.Brief),
    ).toEqual({
      chapter: AssessmentSetupChapter.Brief,
      steps: [
        AssessmentSetupStep.Brief,
        AssessmentSetupStep.Reference,
        AssessmentSetupStep.Criteria,
      ],
    });
  });

  test.each(
    Object.values(AssessmentKind).flatMap((kind) =>
      Object.values(AssessmentSetupMode).flatMap((mode) =>
        [null, CodeTaskType.BugFix].map((codeTaskType) => ({
          kind,
          mode,
          codeTaskType,
        })),
      ),
    ),
  )(
    "keeps every step, in order, for a $kind ($codeTaskType) in $mode mode",
    (input) => {
      expect(
        listAssessmentSetupChapters(input).flatMap((layout) => layout.steps),
      ).toEqual(listAssessmentSetupSteps(input));
    },
  );
});
