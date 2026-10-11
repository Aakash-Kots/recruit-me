import { describe, expect, test } from "vitest";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import {
  isEvalRerunOffered,
  toEvalRerunLabel,
} from "@/lib/helpers/assessment-evals/is-eval-rerun-offered";
import { toQueuedEvalView } from "@/lib/helpers/assessment-evals/to-queued-eval-view";
import type {
  AssessmentEvalRunMeta,
  ReleasedEvalRunView,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const RUN_META: AssessmentEvalRunMeta = {
  runId: "run-1",
  attempt: 2,
  modelId: "model",
  providerSlug: "provider",
  promptVersion: 1,
  codeProfile: null,
  startedAt: new Date("2026-09-20T10:00:00Z"),
  completedAt: new Date("2026-09-20T10:05:00Z"),
  baseSha: "base",
  wasTruncated: true,
  unreviewedPaths: [{ path: "src/big.ts", href: null }],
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

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isEvalRerunOffered", () => {
  test("offers a re-run for failed and citation-failed runs", () => {
    expect(
      isEvalRerunOffered({
        ...RUN_META,
        status: AssessmentEvalRunStatus.Failed,
        error: "x",
      }),
    ).toBe(true);
    expect(
      isEvalRerunOffered({
        ...RUN_META,
        status: AssessmentEvalRunStatus.CitationFailed,
        error: "x",
      }),
    ).toBe(true);
  });

  test("offers a completed run when its prompt is stale", () => {
    expect(isEvalRerunOffered({ ...COMPLETED_RUN, isPromptStale: true })).toBe(
      true,
    );
  });

  test("offers a completed run when an upstream eval it read has re-run", () => {
    expect(
      isEvalRerunOffered({ ...COMPLETED_RUN, isUpstreamChanged: true }),
    ).toBe(true);
  });

  test("never offers a current completed run whose upstreams are unchanged", () => {
    expect(isEvalRerunOffered(COMPLETED_RUN)).toBe(false);
  });

  test("never offers a missing, in-flight or settled run", () => {
    expect(isEvalRerunOffered(null)).toBe(false);
    expect(
      isEvalRerunOffered({
        ...RUN_META,
        status: AssessmentEvalRunStatus.Running,
      }),
    ).toBe(false);
    expect(
      isEvalRerunOffered({
        ...RUN_META,
        status: AssessmentEvalRunStatus.Skipped,
        reason: "Empty.",
      }),
    ).toBe(false);
  });
});

describe("toEvalRerunLabel", () => {
  test("says the run waits while an upstream is in flight", () => {
    expect(
      toEvalRerunLabel({
        eval: AssessmentEval.Steering,
        run: { ...COMPLETED_RUN, isPromptStale: true },
        awaitingUpstream: AssessmentEval.Code,
      }),
    ).toBe("Will run after Code finishes");
  });

  test("names a stale prompt ahead of a changed upstream", () => {
    expect(
      toEvalRerunLabel({
        eval: AssessmentEval.Steering,
        run: { ...COMPLETED_RUN, isPromptStale: true, isUpstreamChanged: true },
        awaitingUpstream: null,
      }),
    ).toBe("Re-run with the current prompt");
  });

  test("names the upstream whose result changed", () => {
    expect(
      toEvalRerunLabel({
        eval: AssessmentEval.Steering,
        run: { ...COMPLETED_RUN, isUpstreamChanged: true },
        awaitingUpstream: null,
      }),
    ).toBe("Re-run with the new Code result");
  });

  test("is a plain re-run for a failed run", () => {
    expect(
      toEvalRerunLabel({
        eval: AssessmentEval.Code,
        run: {
          ...RUN_META,
          status: AssessmentEvalRunStatus.Failed,
          error: "x",
        },
        awaitingUpstream: null,
      }),
    ).toBe("Re-run");
  });
});

describe("toQueuedEvalView", () => {
  test("queues the next attempt and clears what the reset clears", () => {
    expect(
      toQueuedEvalView({
        eval: AssessmentEval.Code,
        label: "Code",
        run: COMPLETED_RUN,
        calibrationLevels: null,
        awaitingUpstream: null,
      }),
    ).toEqual({
      eval: AssessmentEval.Code,
      label: "Code",
      calibrationLevels: null,
      awaitingUpstream: null,
      run: {
        status: AssessmentEvalRunStatus.Pending,
        runId: "run-1",
        attempt: 3,
        modelId: null,
        providerSlug: null,
        promptVersion: null,
        codeProfile: null,
        startedAt: null,
        completedAt: null,
        baseSha: null,
        wasTruncated: false,
        unreviewedPaths: [],
        earlierAttempts: [],
        isUpstreamChanged: false,
        narrativePromptVersion: null,
        recordingPromptVersion: null,
        sessionRecordId: null,
        upstreamAttempts: null,
      },
    });
  });

  test("leaves an eval with no run as it is", () => {
    const view = {
      eval: AssessmentEval.Code,
      label: "Code",
      run: null,
      calibrationLevels: null,
      awaitingUpstream: null,
    };
    expect(toQueuedEvalView(view)).toBe(view);
  });
});
