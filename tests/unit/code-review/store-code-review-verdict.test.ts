import { beforeEach, describe, expect, test, vi } from "vitest";
import { CODE_EVAL_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import {
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import { CodeReviewSlotVerdictKind } from "@/lib/enums/code-review";
import type { JudgedCodeReviewSlotVerdict } from "@/lib/types/code-review";
import type { DbOrTransaction } from "@/server/db/client";

const recordCodeReviewScope = vi.fn();
const storeEvalRunResult = vi.fn();
const settleEvalRun = vi.fn();
const failEvalRun = vi.fn();
const announceEvalRunFinished = vi.fn();

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/code-review/record-code-review-scope", () => ({
  recordCodeReviewScope,
}));
vi.mock("@/server/services/assessment-evals/store-eval-run-result", () => ({
  storeEvalRunResult,
}));
vi.mock("@/server/services/assessment-evals/settle-eval-run", () => ({
  settleEvalRun,
}));
vi.mock("@/server/services/assessment-evals/fail-eval-run", () => ({
  failEvalRun,
}));
vi.mock("@/server/services/assessment-evals/helpers", () => ({
  announceEvalRunFinished,
}));

const { storeCodeReviewVerdict } = await import(
  "@/server/services/code-review/store-code-review-verdict"
);

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const TRANSACTION = { name: "transaction" } as unknown as DbOrTransaction;

const transaction = vi.fn();

/** Whether the mocked transaction's callback has resolved, read when the announce runs. */
const transactionState = { isCommitted: false };

const DATABASE = { transaction } as unknown as DbOrTransaction;

const JUDGED = {
  kind: CodeReviewSlotVerdictKind.Judged,
  judgement: { level: 3 },
  scope: { baseSha: "c".repeat(40), wasTruncated: false, unreviewedPaths: [] },
} as unknown as JudgedCodeReviewSlotVerdict;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

beforeEach(() => {
  transaction
    .mockReset()
    .mockImplementation(async (run: (tx: DbOrTransaction) => Promise<void>) => {
      await run(TRANSACTION);
      transactionState.isCommitted = true;
    });
  transactionState.isCommitted = false;
  announceEvalRunFinished.mockReset().mockImplementation(async () => {
    expect(transactionState.isCommitted).toBe(true);
  });
  for (const writer of [
    recordCodeReviewScope,
    storeEvalRunResult,
    settleEvalRun,
    failEvalRun,
  ]) {
    writer.mockReset().mockResolvedValue(undefined);
  }
});

describe("storeCodeReviewVerdict", () => {
  test("a judged verdict records its scope then its result in one transaction", async () => {
    await storeCodeReviewVerdict({
      runId: "run_1",
      attempt: 2,
      verdict: JUDGED,
      database: DATABASE,
    });

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(recordCodeReviewScope).toHaveBeenCalledWith({
      runId: "run_1",
      attempt: 2,
      scope: JUDGED.scope,
      database: TRANSACTION,
    });
    expect(storeEvalRunResult).toHaveBeenCalledWith({
      runId: "run_1",
      attempt: 2,
      judgement: JUDGED.judgement,
      database: TRANSACTION,
    });
    expect(recordCodeReviewScope.mock.invocationCallOrder[0]).toBeLessThan(
      storeEvalRunResult.mock.invocationCallOrder[0] ?? 0,
    );
  });

  test("a judged verdict is announced once its transaction commits, outside it", async () => {
    await storeCodeReviewVerdict({
      runId: "run_1",
      attempt: 2,
      verdict: JUDGED,
      database: DATABASE,
    });

    expect(announceEvalRunFinished).toHaveBeenCalledExactlyOnceWith({
      runId: "run_1",
      attempt: 2,
      database: DATABASE,
    });
  });

  test("a judged verdict whose transaction fails is never announced", async () => {
    storeEvalRunResult.mockRejectedValue(new Error("connection reset"));

    await expect(
      storeCodeReviewVerdict({
        runId: "run_1",
        attempt: 2,
        verdict: JUDGED,
        database: DATABASE,
      }),
    ).rejects.toThrow("connection reset");
    expect(announceEvalRunFinished).not.toHaveBeenCalled();
  });

  test("a settled verdict settles the run with its reason", async () => {
    await storeCodeReviewVerdict({
      runId: "run_1",
      attempt: 2,
      verdict: {
        kind: CodeReviewSlotVerdictKind.Settled,
        settle: {
          status: AssessmentEvalRunStatus.NotAssessable,
          reason: AssessmentEvalSettleReason.NoReviewableFiles,
        },
      },
      database: DATABASE,
    });

    expect(settleEvalRun).toHaveBeenCalledWith({
      runId: "run_1",
      attempt: 2,
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.NoReviewableFiles,
      promptVersion: CODE_EVAL_PROMPT_VERSION,
      database: DATABASE,
    });
    expect(transaction).not.toHaveBeenCalled();
  });

  test("a failed verdict fails the run with its sentence", async () => {
    await storeCodeReviewVerdict({
      runId: "run_1",
      attempt: 2,
      verdict: { kind: CodeReviewSlotVerdictKind.Failed, error: "It broke." },
      database: DATABASE,
    });

    expect(failEvalRun).toHaveBeenCalledWith({
      runId: "run_1",
      attempt: 2,
      error: "It broke.",
      database: DATABASE,
    });
  });
});
