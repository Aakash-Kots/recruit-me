import { describe, expect, test } from "vitest";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { findTourEval } from "@/lib/helpers/assessment-evals/find-tour-eval";
import type {
  AssessmentEvalRunMeta,
  AssessmentEvalRunView,
  AssessmentEvalView,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const RUN_META: AssessmentEvalRunMeta = {
  runId: "run-1",
  attempt: 1,
  modelId: "model",
  providerSlug: "provider",
  promptVersion: 1,
  startedAt: new Date("2026-09-20T10:00:00Z"),
  completedAt: new Date("2026-09-20T10:05:00Z"),
  baseSha: "base",
  wasTruncated: false,
  unreviewedPaths: [],
  judgedSessionCount: 0,
  observedWorkflow: null,
};

const COMPLETED_RUN: AssessmentEvalRunView = {
  ...RUN_META,
  status: AssessmentEvalRunStatus.Completed,
  level: 3,
  levelLabel: "Competent",
  summary: "Clear modules.",
  dimensions: [],
  strengths: [],
  concerns: [],
  isPromptStale: false,
};

const RUNNING_RUN: AssessmentEvalRunView = {
  ...RUN_META,
  status: AssessmentEvalRunStatus.Running,
};

const FAILED_RUN: AssessmentEvalRunView = {
  ...RUN_META,
  status: AssessmentEvalRunStatus.Failed,
  error: "boom",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildView(
  assessmentEval: AssessmentEval,
  run: AssessmentEvalRunView | null,
): AssessmentEvalView {
  return { eval: assessmentEval, label: assessmentEval, run };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("findTourEval", () => {
  test("picks the first completed eval in board order", () => {
    expect(
      findTourEval([
        buildView(AssessmentEval.CodeQuality, RUNNING_RUN),
        buildView(AssessmentEval.AiCollaboration, COMPLETED_RUN),
        buildView(AssessmentEval.EngineeringProcess, COMPLETED_RUN),
      ]),
    ).toBe(AssessmentEval.AiCollaboration);
  });

  test("returns null when no eval has completed", () => {
    expect(
      findTourEval([
        buildView(AssessmentEval.CodeQuality, null),
        buildView(AssessmentEval.AiCollaboration, FAILED_RUN),
        buildView(AssessmentEval.EngineeringProcess, RUNNING_RUN),
      ]),
    ).toBeNull();
  });

  test("returns null for an empty board", () => {
    expect(findTourEval([])).toBeNull();
  });
});
