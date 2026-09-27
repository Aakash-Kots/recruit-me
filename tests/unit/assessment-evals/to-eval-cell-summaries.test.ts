import { describe, expect, test } from "vitest";
import { ASSESSMENT_EVAL_PROMPT_VERSIONS } from "@/lib/constants/assessment-evals";
import { AssessmentEval, AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import { toEvalCellSummaries } from "@/lib/helpers/assessment-evals/to-eval-cell-summaries";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COLUMNS = [
  AssessmentEval.CodeQuality,
  AssessmentEval.AiCollaboration,
  AssessmentEval.EngineeringProcess,
] as const;

const CODE_QUALITY_VERSION = ASSESSMENT_EVAL_PROMPT_VERSIONS[AssessmentEval.CodeQuality] ?? 1;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toEvalCellSummaries", () => {
  test("gives one cell per column, in column order: off, not run, or the run", () => {
    expect(
      toEvalCellSummaries({
        columns: COLUMNS,
        visible: [AssessmentEval.EngineeringProcess, AssessmentEval.CodeQuality],
        runs: [
          {
            eval: AssessmentEval.CodeQuality,
            status: AssessmentEvalRunStatus.Completed,
            level: 4,
            promptVersion: CODE_QUALITY_VERSION,
          },
        ],
      }),
    ).toEqual([
      {
        eval: AssessmentEval.CodeQuality,
        isVisible: true,
        run: {
          status: AssessmentEvalRunStatus.Completed,
          level: 4,
          isPromptStale: false,
        },
      },
      { eval: AssessmentEval.AiCollaboration, isVisible: false, run: null },
      { eval: AssessmentEval.EngineeringProcess, isVisible: true, run: null },
    ]);
  });

  test("ignores a run for an eval that is not visible", () => {
    const [, cell] = toEvalCellSummaries({
      columns: COLUMNS,
      visible: [],
      runs: [
        {
          eval: AssessmentEval.AiCollaboration,
          status: AssessmentEvalRunStatus.Completed,
          level: 2,
          promptVersion: null,
        },
      ],
    });

    expect(cell).toEqual({ eval: AssessmentEval.AiCollaboration, isVisible: false, run: null });
  });

  test("reads a completed run without a valid level as failed, as the chart counts it", () => {
    const [cell] = toEvalCellSummaries({
      columns: COLUMNS,
      visible: [AssessmentEval.CodeQuality],
      runs: [
        {
          eval: AssessmentEval.CodeQuality,
          status: AssessmentEvalRunStatus.Completed,
          level: 7,
          promptVersion: CODE_QUALITY_VERSION,
        },
      ],
    });

    expect(cell?.run).toEqual({ status: AssessmentEvalRunStatus.Failed });
  });

  test("flags a run judged under an older prompt, and passes other statuses through", () => {
    const [codeQuality, aiCollaboration] = toEvalCellSummaries({
      columns: COLUMNS,
      visible: [AssessmentEval.CodeQuality, AssessmentEval.AiCollaboration],
      runs: [
        {
          eval: AssessmentEval.CodeQuality,
          status: AssessmentEvalRunStatus.Completed,
          level: 3,
          promptVersion: CODE_QUALITY_VERSION - 1,
        },
        {
          eval: AssessmentEval.AiCollaboration,
          status: AssessmentEvalRunStatus.NotAssessable,
          level: null,
          promptVersion: null,
        },
      ],
    });

    expect(codeQuality?.run).toEqual({
      status: AssessmentEvalRunStatus.Completed,
      level: 3,
      isPromptStale: true,
    });
    expect(aiCollaboration?.run).toEqual({ status: AssessmentEvalRunStatus.NotAssessable });
  });
});
