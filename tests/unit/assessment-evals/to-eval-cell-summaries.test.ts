import { describe, expect, test } from "vitest";
import { ASSESSMENT_EVAL_PROMPT_VERSIONS } from "@/lib/constants/assessment-evals";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { toEvalCellSummaries } from "@/lib/helpers/assessment-evals/to-eval-cell-summaries";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COLUMNS = [AssessmentEval.Code, AssessmentEval.Steering] as const;

const CODE_EVAL_VERSION =
  ASSESSMENT_EVAL_PROMPT_VERSIONS[AssessmentEval.Code] ?? 1;

const UNSTAMPED = {
  narrativePromptVersion: null,
  recordingPromptVersion: null,
  codeTaskType: null,
  profileVersion: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toEvalCellSummaries", () => {
  test("gives one cell per column, in column order: the run or not run", () => {
    expect(
      toEvalCellSummaries({
        columns: COLUMNS,
        visible: [AssessmentEval.Steering, AssessmentEval.Code],
        runs: [
          {
            eval: AssessmentEval.Code,
            status: AssessmentEvalRunStatus.Completed,
            level: 4,
            promptVersion: CODE_EVAL_VERSION,
            ...UNSTAMPED,
          },
        ],
      }),
    ).toEqual([
      {
        eval: AssessmentEval.Code,
        isVisible: true,
        run: {
          status: AssessmentEvalRunStatus.Completed,
          level: 4,
          isPromptStale: false,
        },
      },
      { eval: AssessmentEval.Steering, isVisible: true, run: null },
    ]);
  });

  test("ignores a run for an eval that is not visible", () => {
    const [, cell] = toEvalCellSummaries({
      columns: COLUMNS,
      visible: [],
      runs: [
        {
          eval: AssessmentEval.Steering,
          status: AssessmentEvalRunStatus.Completed,
          level: 2,
          promptVersion: null,
          ...UNSTAMPED,
        },
      ],
    });

    expect(cell).toEqual({
      eval: AssessmentEval.Steering,
      isVisible: false,
      run: null,
    });
  });

  test("reads a completed run without a valid level as failed, as the chart counts it", () => {
    const [cell] = toEvalCellSummaries({
      columns: COLUMNS,
      visible: [AssessmentEval.Code],
      runs: [
        {
          eval: AssessmentEval.Code,
          status: AssessmentEvalRunStatus.Completed,
          level: 7,
          promptVersion: CODE_EVAL_VERSION,
          ...UNSTAMPED,
        },
      ],
    });

    expect(cell?.run).toEqual({ status: AssessmentEvalRunStatus.Failed });
  });

  test("flags a run judged under an older prompt, and passes other statuses through", () => {
    const [codeEval, steering] = toEvalCellSummaries({
      columns: COLUMNS,
      visible: [AssessmentEval.Code, AssessmentEval.Steering],
      runs: [
        {
          eval: AssessmentEval.Code,
          status: AssessmentEvalRunStatus.Completed,
          level: 3,
          promptVersion: CODE_EVAL_VERSION - 1,
          ...UNSTAMPED,
        },
        {
          eval: AssessmentEval.Steering,
          status: AssessmentEvalRunStatus.NotAssessable,
          level: null,
          promptVersion: null,
          ...UNSTAMPED,
        },
      ],
    });

    expect(codeEval?.run).toEqual({
      status: AssessmentEvalRunStatus.Completed,
      level: 3,
      isPromptStale: true,
    });
    expect(steering?.run).toEqual({
      status: AssessmentEvalRunStatus.NotAssessable,
    });
  });

  test("reads a completed Steering run by its level, and one without a level as failed", () => {
    const steeringRun = {
      eval: AssessmentEval.Steering,
      status: AssessmentEvalRunStatus.Completed,
      promptVersion: ASSESSMENT_EVAL_PROMPT_VERSIONS[AssessmentEval.Steering],
      ...UNSTAMPED,
    };
    const [, levelled] = toEvalCellSummaries({
      columns: COLUMNS,
      visible: [AssessmentEval.Steering],
      runs: [{ ...steeringRun, level: 4 }],
    });
    const [, unlevelled] = toEvalCellSummaries({
      columns: COLUMNS,
      visible: [AssessmentEval.Steering],
      runs: [{ ...steeringRun, level: null }],
    });

    expect(levelled?.run).toEqual({
      status: AssessmentEvalRunStatus.Completed,
      level: 4,
      isPromptStale: false,
    });
    expect(unlevelled?.run).toEqual({ status: AssessmentEvalRunStatus.Failed });
  });
});
