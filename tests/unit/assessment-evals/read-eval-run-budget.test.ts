import { describe, expect, test, vi } from "vitest";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { EvalRunNotFoundError } from "@/lib/errors/assessment-evals";
import { createRecordingDatabase, toWhereParams } from "../_recording-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

const { readEvalRunBudget } = await import(
  "@/server/services/assessment-evals/read-eval-run-budget"
);

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readEvalRunBudget", () => {
  test("leaves the eval's cap less what the attempt spent", async () => {
    const recording = createRecordingDatabase(() => [
      { eval: AssessmentEval.Steering, costNanoUsd: 500_000_000 },
    ]);

    expect(
      await readEvalRunBudget({
        runId: "run_1",
        attempt: 3,
        database: recording.database,
      }),
    ).toEqual({ spentNanoUsd: 500_000_000, remainingNanoUsd: 1_500_000_000 });
    const [select] = recording.queries();
    expect(select && toWhereParams(select)).toEqual(["run_1", 3]);
  });

  test("goes negative once an attempt overshoots", async () => {
    const recording = createRecordingDatabase(() => [
      { eval: AssessmentEval.Steering, costNanoUsd: 2_100_000_000 },
    ]);

    const budget = await readEvalRunBudget({
      runId: "run_1",
      attempt: 1,
      database: recording.database,
    });

    expect(budget.remainingNanoUsd).toBe(-100_000_000);
  });

  test("throws for a run attempt that doesn't exist", async () => {
    const recording = createRecordingDatabase(() => []);

    await expect(
      readEvalRunBudget({
        runId: "run_1",
        attempt: 1,
        database: recording.database,
      }),
    ).rejects.toBeInstanceOf(EvalRunNotFoundError);
  });
});
