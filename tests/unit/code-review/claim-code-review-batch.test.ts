import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import type { AssessmentEvalRunRequestedEvent } from "@/lib/schemas";
import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import type { DbOrTransaction } from "@/server/db/client";

const claimEvalRun = vi.fn();
const failEvalRun = vi.fn();

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessment-evals/claim-eval-run", () => ({
  claimEvalRun,
}));
vi.mock("@/server/services/assessment-evals/fail-eval-run", () => ({
  failEvalRun,
}));

const { claimCodeReviewBatch } = await import(
  "@/server/services/code-review/claim-code-review-batch"
);

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const DATABASE = {} as DbOrTransaction;

function request(runId: string, attempt = 1): AssessmentEvalRunRequestedEvent {
  return { runId, attempt, eval: AssessmentEval.Code, organizationId: "org_1" };
}

function claimed(runId: string, attempt = 1): ClaimedEvalRun {
  return {
    runId,
    attempt,
    assessmentId: `asmt_${runId}`,
    organizationId: "org_1",
    eval: AssessmentEval.Code,
    headSha: "b".repeat(40),
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

beforeEach(() => {
  claimEvalRun
    .mockReset()
    .mockImplementation(async ({ runId, attempt }) => claimed(runId, attempt));
  failEvalRun.mockReset().mockResolvedValue(undefined);
});

describe("claimCodeReviewBatch", () => {
  test("claims each run once, at its newest attempt", async () => {
    const runs = await claimCodeReviewBatch({
      requests: [request("run_1"), request("run_2"), request("run_1", 2)],
      database: DATABASE,
    });

    expect(runs).toEqual([claimed("run_2"), claimed("run_1", 2)]);
    expect(claimEvalRun).toHaveBeenCalledTimes(2);
  });

  test("drops a run another delivery already claimed", async () => {
    claimEvalRun.mockImplementation(async ({ runId, attempt }) =>
      runId === "run_1" ? null : claimed(runId, attempt),
    );

    const runs = await claimCodeReviewBatch({
      requests: [request("run_1"), request("run_2")],
      database: DATABASE,
    });

    expect(runs).toEqual([claimed("run_2")]);
  });

  test("fails and drops a run whose assessment is gone, keeping the rest", async () => {
    claimEvalRun.mockImplementation(async ({ runId, attempt }) => {
      if (runId === "run_1") throw new AssessmentNotFoundError();
      return claimed(runId, attempt);
    });

    const runs = await claimCodeReviewBatch({
      requests: [request("run_1"), request("run_2")],
      database: DATABASE,
    });

    expect(runs).toEqual([claimed("run_2")]);
    expect(failEvalRun).toHaveBeenCalledWith({
      runId: "run_1",
      attempt: 1,
      error: "Assessment not found",
      database: DATABASE,
    });
  });

  test("any other claim failure fails the step", async () => {
    claimEvalRun.mockRejectedValue(new Error("connection reset"));

    await expect(
      claimCodeReviewBatch({
        requests: [request("run_1")],
        database: DATABASE,
      }),
    ).rejects.toThrow("connection reset");
    expect(failEvalRun).not.toHaveBeenCalled();
  });
});
