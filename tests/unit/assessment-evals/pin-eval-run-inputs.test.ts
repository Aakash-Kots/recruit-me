import { describe, expect, test, vi } from "vitest";
import {
  AssessmentEval,
  EvalRunEventKind,
  EvalRunEventSource,
} from "@/lib/enums/assessment-evals";
import {
  createRecordingDatabase,
  RecordedOperation,
  withRecordedTransaction,
} from "../_recording-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

const { pinEvalRunInputs } = await import(
  "@/server/services/assessment-evals/pin-eval-run-inputs"
);

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const PIN = {
  runId: "run_1",
  attempt: 2,
  sessionRecordId: "record_1",
  upstreamAttempts: { [AssessmentEval.Code]: 1 },
};

function recordPin(isRunning: boolean) {
  const recording = createRecordingDatabase((query) =>
    query.operation === RecordedOperation.Update && isRunning
      ? [{ id: "run_1" }]
      : [],
  );
  return {
    queries: recording.queries,
    database: withRecordedTransaction(recording.database),
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("pinEvalRunInputs", () => {
  test("stamps the running run and logs inputs_pinned in one transaction", async () => {
    const recording = recordPin(true);

    await expect(
      pinEvalRunInputs({ ...PIN, database: recording.database }),
    ).resolves.toBe(true);

    const [update, insert, ...rest] = recording.queries();
    expect(rest).toEqual([]);
    expect(update).toMatchObject({
      operation: RecordedOperation.Update,
      table: "assessment_eval_run",
      transactionDepth: 1,
      isReturning: true,
      set: {
        sessionRecordId: "record_1",
        upstreamAttempts: { [AssessmentEval.Code]: 1 },
      },
    });
    expect(insert).toMatchObject({
      operation: RecordedOperation.Insert,
      table: "assessment_eval_run_event",
      transactionDepth: 1,
      isConflictIgnored: true,
      conflictTarget: ["run_id", "attempt", "dedupe_key"],
      values: [
        {
          runId: "run_1",
          attempt: 2,
          source: EvalRunEventSource.Server,
          kind: EvalRunEventKind.InputsPinned,
          dedupeKey: "server:pin-inputs",
          payload: {
            kind: EvalRunEventKind.InputsPinned,
            sessionRecordId: "record_1",
            upstreamAttempts: { [AssessmentEval.Code]: 1 },
          },
        },
      ],
    });
  });

  test("writes no event for a run that is no longer running this attempt", async () => {
    const recording = recordPin(false);

    await expect(
      pinEvalRunInputs({ ...PIN, database: recording.database }),
    ).resolves.toBe(false);

    expect(
      recording.queries().map((query) => query.operation),
    ).toEqual([RecordedOperation.Update]);
  });
});
