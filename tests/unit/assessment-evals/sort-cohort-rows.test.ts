import { describe, expect, test } from "vitest";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  BriefCohortSortKey,
} from "@/lib/enums/assessment-evals";
import { sortCohortRows } from "@/lib/helpers/assessment-evals/sort-cohort-rows";
import type {
  BriefCohortRow,
  EvalCellSummary,
} from "@/lib/types/assessment-evals";
import { buildCohortAssessment } from "../assessments/_build-cohort-assessment";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildRowInput = {
  id: string;
  candidateName: string;
  submittedAt: string;
  cell: EvalCellSummary;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildRow({
  id,
  candidateName,
  submittedAt,
  cell,
}: BuildRowInput): BriefCohortRow {
  return {
    assessment: buildCohortAssessment({
      id,
      candidateName,
      milestones: { submittedAt: new Date(submittedAt) },
    }),
    cells: [cell],
  };
}

function completedCell(level: number): EvalCellSummary {
  return {
    eval: AssessmentEval.Code,
    isVisible: true,
    run: {
      status: AssessmentEvalRunStatus.Completed,
      isInCalibration: false,
      level,
      isPromptStale: false,
    },
  };
}

function calibratingCell(): EvalCellSummary {
  return {
    eval: AssessmentEval.Code,
    isVisible: true,
    run: {
      status: AssessmentEvalRunStatus.Completed,
      isInCalibration: true,
      isPromptStale: false,
    },
  };
}

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROWS: readonly BriefCohortRow[] = [
  buildRow({
    id: "off",
    candidateName: "Cy",
    submittedAt: "2026-09-05T00:00:00Z",
    cell: { eval: AssessmentEval.Code, isVisible: false, run: null },
  }),
  buildRow({
    id: "level-2",
    candidateName: "Ada",
    submittedAt: "2026-09-04T00:00:00Z",
    cell: completedCell(2),
  }),
  buildRow({
    id: "not-run",
    candidateName: "Bo",
    submittedAt: "2026-09-03T00:00:00Z",
    cell: { eval: AssessmentEval.Code, isVisible: true, run: null },
  }),
  buildRow({
    id: "failed",
    candidateName: "Di",
    submittedAt: "2026-09-02T00:00:00Z",
    cell: {
      eval: AssessmentEval.Code,
      isVisible: true,
      run: { status: AssessmentEvalRunStatus.Failed },
    },
  }),
  buildRow({
    id: "level-4-older",
    candidateName: "Ed",
    submittedAt: "2026-09-01T00:00:00Z",
    cell: completedCell(4),
  }),
  buildRow({
    id: "level-4-newer",
    candidateName: "Fi",
    submittedAt: "2026-09-06T00:00:00Z",
    cell: completedCell(4),
  }),
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("sortCohortRows", () => {
  test("sorts newest collected first by default", () => {
    expect(
      sortCohortRows({
        rows: ROWS,
        sort: { key: BriefCohortSortKey.Collected },
      }).map((row) => row.assessment.id),
    ).toEqual([
      "level-4-newer",
      "off",
      "level-2",
      "not-run",
      "failed",
      "level-4-older",
    ]);
  });

  test("sorts by candidate name A to Z", () => {
    expect(
      sortCohortRows({
        rows: ROWS,
        sort: { key: BriefCohortSortKey.Name },
      }).map((row) => row.assessment.candidateName),
    ).toEqual(["Ada", "Bo", "Cy", "Di", "Ed", "Fi"]);
  });

  test("sorts an eval highest level first, then unscored, then not run, then off", () => {
    expect(
      sortCohortRows({
        rows: ROWS,
        sort: { key: BriefCohortSortKey.Eval, eval: AssessmentEval.Code },
      }).map((row) => row.assessment.id),
    ).toEqual([
      "level-4-newer",
      "level-4-older",
      "level-2",
      "failed",
      "not-run",
      "off",
    ]);
  });

  test("sorts a run in calibration after every level and before every unscored status", () => {
    const rows = [
      ...ROWS,
      buildRow({
        id: "calibrating",
        candidateName: "Gu",
        submittedAt: "2026-09-07T00:00:00Z",
        cell: calibratingCell(),
      }),
    ];
    expect(
      sortCohortRows({
        rows,
        sort: { key: BriefCohortSortKey.Eval, eval: AssessmentEval.Code },
      }).map((row) => row.assessment.id),
    ).toEqual([
      "level-4-newer",
      "level-4-older",
      "level-2",
      "calibrating",
      "failed",
      "not-run",
      "off",
    ]);
  });

  test("leaves the input untouched", () => {
    const ids = ROWS.map((row) => row.assessment.id);
    sortCohortRows({ rows: ROWS, sort: { key: BriefCohortSortKey.Name } });

    expect(ROWS.map((row) => row.assessment.id)).toEqual(ids);
  });
});
