import { beforeEach, describe, expect, test, vi } from "vitest";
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

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/code-review/record-code-review-scope", () => ({
  recordCodeReviewScope,
}));
vi.mock("@/server/services/assessment-evals/store-eval-run-result", () => ({
  storeEvalRunResult,
}));
vi.mock("@/server/services/assessment-evals/settle-eval-run", () => ({ settleEvalRun }));
vi.mock("@/server/services/assessment-evals/fail-eval-run", () => ({ failEvalRun }));

const { storeCodeReviewVerdict } = await import(
  "@/server/services/code-review/store-code-review-verdict"
);

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const TRANSACTION = { name: "transaction" } as unknown as DbOrTransaction;

const transaction = vi.fn();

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
    .mockImplementation(async (run: (tx: DbOrTransaction) => Promise<void>) =>
      run(TRANSACTION),
    );
  for (const writer of [recordCodeReviewScope, storeEvalRunResult, settleEvalRun, failEvalRun]) {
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
