import { describe, expect, test } from "vitest";
import {
  AssessmentKind,
  AssessmentSetupChapter,
  AssessmentSetupMode,
  AssessmentSetupStep,
} from "@/lib/enums/assessments";
import { listAssessmentSetupChapters } from "@/lib/helpers/assessments/list-assessment-setup-chapters";
import { listAssessmentSetupSteps } from "@/lib/helpers/assessments/list-assessment-setup-steps";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listAssessmentSetupChapters", () => {
  test("walks a new coding task through basics, its brief and criteria, setup and review", () => {
    expect(
      listAssessmentSetupChapters({
        kind: AssessmentKind.Code,
        mode: AssessmentSetupMode.Create,
      }),
    ).toEqual([
      {
        chapter: AssessmentSetupChapter.Type,
        steps: [AssessmentSetupStep.Type],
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

  test.each(
    Object.values(AssessmentKind).flatMap((kind) =>
      Object.values(AssessmentSetupMode).map((mode) => ({ kind, mode })),
    ),
  )(
    "keeps every step, in order, for a $kind in $mode mode",
    ({ kind, mode }) => {
      expect(
        listAssessmentSetupChapters({ kind, mode }).flatMap(
          (layout) => layout.steps,
        ),
      ).toEqual(listAssessmentSetupSteps({ kind, mode }));
    },
  );
});
