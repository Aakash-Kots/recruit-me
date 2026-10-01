import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import {
  CodeReviewBaselineMissingError,
  CodeReviewCloneUnavailableError,
  ReviewSandboxError,
} from "@/lib/errors/code-review";
import { toReservedSandboxId } from "@/lib/helpers/code-review/code-review-capacity";
import type { ClaimedEvalRun } from "@/lib/types/assessment-evals";
import type { ReviewSandbox } from "@/lib/types/code-review";
import {
  RecordedOperation,
  createRecordingDatabase,
} from "../_recording-database";

const createReviewSandbox = vi.fn();
const killReviewSandbox = vi.fn();
const startCodeReviewSlot = vi.fn();
const settleEvalRun = vi.fn();
const failEvalRun = vi.fn();
const revokeEvalRunToken = vi.fn();

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/sandbox/e2b-review-sandbox", () => ({
  createReviewSandbox,
  killReviewSandbox,
}));
vi.mock("@/server/services/code-review/start-code-review-slot", () => ({
  startCodeReviewSlot,
}));
vi.mock("@/server/services/assessment-evals/settle-eval-run", () => ({
  settleEvalRun,
}));
vi.mock("@/server/services/assessment-evals/fail-eval-run", () => ({
  failEvalRun,
}));
vi.mock("@/server/services/assessment-evals/revoke-eval-run-token", () => ({
  revokeEvalRunToken,
}));

const { startCodeReviewBatch } = await import(
  "@/server/services/code-review/start-code-review-batch"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoredRun = {
  id: string;
  attempt: number;
  status: AssessmentEvalRunStatus;
  providerSandboxId: string | null;
};

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const kill = vi.fn();

const SANDBOX = {
  providerSandboxId: "sbx_new",
  kill,
} as unknown as ReviewSandbox;

function run(runId: string, attempt = 1): ClaimedEvalRun {
  return {
    runId,
    attempt,
    assessmentId: `asmt_${runId}`,
    organizationId: "org_1",
    eval: AssessmentEval.Code,
    headSha: "b".repeat(40),
  };
}

function stored(
  id: string,
  overrides: Partial<Omit<StoredRun, "id">> = {},
): StoredRun {
  return {
    id,
    attempt: 1,
    status: AssessmentEvalRunStatus.Running,
    providerSandboxId: toReservedSandboxId("batch_1"),
    ...overrides,
  };
}

function databaseWith(rows: StoredRun[]) {
  return createRecordingDatabase((query) =>
    query.operation === RecordedOperation.Select ? rows : [],
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

beforeEach(() => {
  createReviewSandbox.mockReset().mockResolvedValue(SANDBOX);
  killReviewSandbox.mockReset().mockResolvedValue(undefined);
  kill.mockReset().mockResolvedValue(undefined);
  startCodeReviewSlot
    .mockReset()
    .mockImplementation(async ({ run, slotIndex }) => ({
      runId: run.runId,
      attempt: run.attempt,
      slotIndex,
    }));
  for (const writer of [settleEvalRun, failEvalRun, revokeEvalRunToken]) {
    writer.mockReset().mockResolvedValue(undefined);
  }
});

describe("startCodeReviewBatch", () => {
  test("each unstarted slot reaches its own writer and the rest are handed back", async () => {
    const runs = [run("run_1"), run("run_2"), run("run_3"), run("run_4")];
    startCodeReviewSlot.mockImplementation(async ({ run, slotIndex }) => {
      if (run.runId === "run_2") throw new CodeReviewBaselineMissingError();
      if (run.runId === "run_3") throw new CodeReviewCloneUnavailableError();
      if (run.runId === "run_4") throw new ReviewSandboxError("write failed");
      return { runId: run.runId, attempt: run.attempt, slotIndex };
    });
    const { database } = databaseWith(runs.map((each) => stored(each.runId)));

    const started = await startCodeReviewBatch({ runs, database });

    expect(started).toEqual({
      providerSandboxId: "sbx_new",
      slots: [{ runId: "run_1", attempt: 1, slotIndex: 0 }],
    });
    expect(settleEvalRun).toHaveBeenCalledWith(
      expect.objectContaining({
        runId: "run_2",
        status: AssessmentEvalRunStatus.Skipped,
        reason: AssessmentEvalSettleReason.NoBaseline,
      }),
    );
    expect(settleEvalRun).toHaveBeenCalledWith(
      expect.objectContaining({
        runId: "run_3",
        status: AssessmentEvalRunStatus.NotAssessable,
        reason: AssessmentEvalSettleReason.CompareUnavailable,
      }),
    );
    expect(failEvalRun).toHaveBeenCalledWith(
      expect.objectContaining({ runId: "run_4", error: "write failed" }),
    );
    expect(revokeEvalRunToken).toHaveBeenCalledWith(
      expect.objectContaining({ runId: "run_4" }),
    );
    expect(kill).not.toHaveBeenCalled();
  });

  test("a VM with no started slot is killed and not handed back", async () => {
    startCodeReviewSlot.mockRejectedValue(new CodeReviewBaselineMissingError());
    const { database } = databaseWith([stored("run_1")]);

    const started = await startCodeReviewBatch({
      runs: [run("run_1")],
      database,
    });

    expect(started).toEqual({ providerSandboxId: null, slots: [] });
    expect(kill).toHaveBeenCalledTimes(1);
  });

  test("a throw after the VM exists kills it and rethrows", async () => {
    startCodeReviewSlot.mockRejectedValue(
      new ReviewSandboxError("write failed"),
    );
    failEvalRun.mockRejectedValue(new Error("connection reset"));
    const { database } = databaseWith([stored("run_1")]);

    await expect(
      startCodeReviewBatch({ runs: [run("run_1")], database }),
    ).rejects.toThrow("connection reset");
    expect(kill).toHaveBeenCalledTimes(1);
  });

  test("a retry kills the earlier try's VM and starts only runs still running", async () => {
    const runs = [run("run_1"), run("run_2"), run("run_3", 2)];
    const { database } = databaseWith([
      stored("run_1", { providerSandboxId: "sbx_old" }),
      stored("run_2", {
        providerSandboxId: "sbx_old",
        status: AssessmentEvalRunStatus.Skipped,
      }),
      // Re-run since the claim: a newer batch owns this row and its VM.
      stored("run_3", { attempt: 3, providerSandboxId: "sbx_other" }),
    ]);

    const started = await startCodeReviewBatch({ runs, database });

    expect(killReviewSandbox).toHaveBeenCalledTimes(1);
    expect(killReviewSandbox).toHaveBeenCalledWith({
      providerSandboxId: "sbx_old",
    });
    expect(started.slots).toEqual([
      { runId: "run_1", attempt: 1, slotIndex: 0 },
    ]);
  });

  test("no run still running means no VM at all", async () => {
    const { database } = databaseWith([
      stored("run_1", { status: AssessmentEvalRunStatus.Failed }),
    ]);

    const started = await startCodeReviewBatch({
      runs: [run("run_1")],
      database,
    });

    expect(started).toEqual({ providerSandboxId: null, slots: [] });
    expect(createReviewSandbox).not.toHaveBeenCalled();
  });
});
