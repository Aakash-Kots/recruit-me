import { describe, expect, test } from "vitest";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { isEvalRerunOffered } from "@/lib/helpers/assessment-evals/is-eval-rerun-offered";
import { toQueuedEvalView } from "@/lib/helpers/assessment-evals/to-queued-eval-view";
import type {
  AssessmentEvalRunMeta,
  AssessmentEvalRunView,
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
  criteria: null,
  isPromptStale: false,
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

  test("offers a completed run only when its prompt is stale", () => {
    expect(isEvalRerunOffered(COMPLETED_RUN)).toBe(false);
    expect(isEvalRerunOffered({ ...COMPLETED_RUN, isPromptStale: true })).toBe(
      true,
    );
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

describe("toQueuedEvalView", () => {
  test("queues the next attempt and clears what the reset clears", () => {
    expect(
      toQueuedEvalView({
        eval: AssessmentEval.Code,
        label: "Code",
        run: COMPLETED_RUN,
      }),
    ).toEqual({
      eval: AssessmentEval.Code,
      label: "Code",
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
      },
    });
  });

  test("leaves an eval with no run as it is", () => {
    const view = { eval: AssessmentEval.Code, label: "Code", run: null };
    expect(toQueuedEvalView(view)).toBe(view);
  });
});
