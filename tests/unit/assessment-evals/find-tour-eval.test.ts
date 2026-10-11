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
  ReleasedEvalRunView,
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
  codeProfile: null,
  startedAt: new Date("2026-09-20T10:00:00Z"),
  completedAt: new Date("2026-09-20T10:05:00Z"),
  baseSha: "base",
  wasTruncated: false,
  unreviewedPaths: [],
  earlierAttempts: [],
  isUpstreamChanged: false,
  narrativePromptVersion: null,
  recordingPromptVersion: null,
  sessionRecordId: null,
  upstreamAttempts: null,
};

const COMPLETED_RUN: ReleasedEvalRunView = {
  ...RUN_META,
  status: AssessmentEvalRunStatus.Completed,
  isInCalibration: false,
  level: 3,
  levelLabel: "Competent",
  summary: "Clear modules.",
  dimensions: [],
  strengths: [],
  concerns: [],
  criteria: null,
  isPromptStale: false,
  coverage: null,
  incidents: [],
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
  return {
    eval: assessmentEval,
    label: assessmentEval,
    run,
    calibrationLevels: null,
    awaitingUpstream: null,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("findTourEval", () => {
  test("picks the first completed eval in board order", () => {
    expect(
      findTourEval([
        buildView(AssessmentEval.Code, RUNNING_RUN),
        buildView(AssessmentEval.Steering, COMPLETED_RUN),
      ]),
    ).toBe(AssessmentEval.Steering);
  });

  test("returns null when no eval has completed", () => {
    expect(
      findTourEval([
        buildView(AssessmentEval.Code, null),
        buildView(AssessmentEval.Steering, FAILED_RUN),
      ]),
    ).toBeNull();
  });

  test("returns null for an empty board", () => {
    expect(findTourEval([])).toBeNull();
  });
});
