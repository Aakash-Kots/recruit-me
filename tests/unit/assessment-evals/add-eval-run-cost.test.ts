import { afterEach, describe, expect, test, vi } from "vitest";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  toWhereParams,
} from "../_recording-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

const { addEvalRunCost } = await import(
  "@/server/services/assessment-evals/add-eval-run-cost"
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The one update a cost of `costNanoUsd` sends. */
async function sentUpdate(costNanoUsd: number | null): Promise<RecordedQuery> {
  const recording = createRecordingDatabase(() => []);
  await addEvalRunCost({
    runId: "run_1",
    attempt: 2,
    costNanoUsd,
    modelId: "gemini-test",
    providerSlug: "gemini",
    database: recording.database,
  });
  const updates = recording
    .queries()
    .filter((query) => query.operation === RecordedOperation.Update);
  expect(updates).toHaveLength(1);
  const [update] = updates;
  if (update === undefined) throw new Error("no update sent");
  return update;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("addEvalRunCost", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("adds the cost and stamps what served it, only on the running attempt", async () => {
    const update = await sentUpdate(5_000);

    expect(update.table).toBe("assessment_eval_run");
    expect(update.set).toMatchObject({
      modelId: "gemini-test",
      providerSlug: "gemini",
    });
    expect(toWhereParams(update)).toEqual([
      "run_1",
      2,
      AssessmentEvalRunStatus.Running,
    ]);
  });

  test("bills an unpriced call as zero and says so", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    await sentUpdate(null);

    expect(consoleError).toHaveBeenCalledOnce();
  });

  test("stays quiet for a priced call", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    await sentUpdate(0);

    expect(consoleError).not.toHaveBeenCalled();
  });
});
