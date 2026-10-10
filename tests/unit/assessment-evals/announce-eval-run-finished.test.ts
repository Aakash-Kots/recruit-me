import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  CODE_EVAL_PROMPT_VERSION,
  STEERING_PROMPT_VERSION,
} from "@/lib/constants/assessment-evals";
import { INNGEST_EVENT_ASSESSMENT_EVAL_RUN_FINISHED } from "@/lib/constants/inngest-events";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  toWhereParams,
} from "../_recording-database";

const { inngestSendMock } = vi.hoisted(() => ({ inngestSendMock: vi.fn() }));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/inngest", () => ({ inngest: { send: inngestSendMock } }));
vi.mock("@/server/sandbox/e2b-review-sandbox", () => ({
  killReviewSandbox: vi.fn().mockResolvedValue(undefined),
}));

const { settleEvalRun } = await import(
  "@/server/services/assessment-evals/settle-eval-run"
);
const { failEvalRun } = await import(
  "@/server/services/assessment-evals/fail-eval-run"
);
const { reconcileStuckCodeReviews } = await import(
  "@/server/services/code-review/reconcile-stuck-code-reviews"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The run row as the announce reads it back. */
type StoredRunRow = {
  assessmentId: string;
  eval: AssessmentEval;
  headSha: string;
  attempt: number;
  status: AssessmentEvalRunStatus;
};

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const HEAD_SHA = "a".repeat(40);

function storedRow(status: AssessmentEvalRunStatus, attempt = 2): StoredRunRow {
  return {
    assessmentId: "asm_1",
    eval: AssessmentEval.Code,
    headSha: HEAD_SHA,
    attempt,
    status,
  };
}

// The announce looks the row up by id alone; any other select is the caller's.
function isAnnounceLookup(query: RecordedQuery): boolean {
  return (
    query.operation === RecordedOperation.Select &&
    toWhereParams(query).length === 1
  );
}

function recordingWith(row: StoredRunRow | null) {
  return createRecordingDatabase((query) =>
    isAnnounceLookup(query) && row !== null ? [row] : [],
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

beforeEach(() => {
  inngestSendMock.mockReset().mockResolvedValue(undefined);
});

describe("announcing a finished eval run", () => {
  test("settleEvalRun announces the run it settled, keyed on run and attempt", async () => {
    const recording = recordingWith(
      storedRow(AssessmentEvalRunStatus.NotAssessable),
    );

    await settleEvalRun({
      runId: "run_1",
      attempt: 2,
      status: AssessmentEvalRunStatus.NotAssessable,
      reason: AssessmentEvalSettleReason.TooLittleAgentWork,
      promptVersion: STEERING_PROMPT_VERSION,
      database: recording.database,
    });

    expect(inngestSendMock).toHaveBeenCalledExactlyOnceWith({
      id: "eval-run-finished-run_1-2",
      name: INNGEST_EVENT_ASSESSMENT_EVAL_RUN_FINISHED,
      data: {
        runId: "run_1",
        assessmentId: "asm_1",
        eval: AssessmentEval.Code,
        headSha: HEAD_SHA,
        attempt: 2,
        status: AssessmentEvalRunStatus.NotAssessable,
      },
    });
    const operations = recording.queries().map((query) => query.operation);
    expect(operations).toEqual([
      RecordedOperation.Update,
      RecordedOperation.Select,
    ]);
  });

  test("failEvalRun re-announces a run already terminal at its attempt, for a retried send", async () => {
    await failEvalRun({
      runId: "run_1",
      attempt: 2,
      error: "It broke.",
      database: recordingWith(storedRow(AssessmentEvalRunStatus.Completed))
        .database,
    });

    expect(inngestSendMock).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        id: "eval-run-finished-run_1-2",
        data: expect.objectContaining({
          status: AssessmentEvalRunStatus.Completed,
        }),
      }),
    );
  });

  test("announces nothing once a re-run has moved the row to a newer attempt", async () => {
    await failEvalRun({
      runId: "run_1",
      attempt: 2,
      error: "It broke.",
      database: recordingWith(storedRow(AssessmentEvalRunStatus.Failed, 3))
        .database,
    });

    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("announces nothing for a row still in flight, or gone", async () => {
    await settleEvalRun({
      runId: "run_1",
      attempt: 2,
      status: AssessmentEvalRunStatus.Skipped,
      reason: AssessmentEvalSettleReason.NoBaseline,
      promptVersion: CODE_EVAL_PROMPT_VERSION,
      database: recordingWith(storedRow(AssessmentEvalRunStatus.Running))
        .database,
    });
    await settleEvalRun({
      runId: "run_1",
      attempt: 2,
      status: AssessmentEvalRunStatus.Skipped,
      reason: AssessmentEvalSettleReason.NoBaseline,
      promptVersion: CODE_EVAL_PROMPT_VERSION,
      database: recordingWith(null).database,
    });

    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("a send that fails is thrown, so the step retries", async () => {
    inngestSendMock.mockRejectedValue(new Error("inngest down"));

    await expect(
      failEvalRun({
        runId: "run_1",
        attempt: 2,
        error: "It broke.",
        database: recordingWith(storedRow(AssessmentEvalRunStatus.Failed))
          .database,
      }),
    ).rejects.toThrow("inngest down");
  });

  test("reconcileStuckCodeReviews announces every run it failed, at that run's attempt", async () => {
    const recording = createRecordingDatabase((query) => {
      if (isAnnounceLookup(query)) {
        const [runId] = toWhereParams(query);
        return [
          {
            ...storedRow(AssessmentEvalRunStatus.Failed),
            attempt: runId === "run_1" ? 1 : 4,
          },
        ];
      }
      if (query.operation === RecordedOperation.Select) {
        return [
          { id: "run_1", providerSandboxId: null },
          { id: "run_2", providerSandboxId: null },
        ];
      }
      return query.isReturning
        ? [
            { id: "run_1", attempt: 1 },
            { id: "run_2", attempt: 4 },
          ]
        : [];
    });

    await reconcileStuckCodeReviews({ database: recording.database });

    expect(
      inngestSendMock.mock.calls.map(([event]) => event.id).sort(),
    ).toEqual(["eval-run-finished-run_1-1", "eval-run-finished-run_2-4"]);
  });
});
