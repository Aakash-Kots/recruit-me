import { describe, expect, test, vi } from "vitest";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { EvalRunNotAuthenticatedError } from "@/lib/errors/assessment-evals";
import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";
import { createRecordingDatabase, toWhereParams } from "../_recording-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

const { authenticateEvalRunToken } = await import(
  "@/server/services/assessment-evals/authenticate-eval-run-token"
);

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const TOKEN = "a".repeat(64);

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("authenticateEvalRunToken", () => {
  test("resolves a running code-eval run", async () => {
    const recording = createRecordingDatabase(() => [
      { id: "run_1", attempt: 2, eval: AssessmentEval.Code, costNanoUsd: 5 },
    ]);

    const run = await authenticateEvalRunToken({
      token: TOKEN,
      database: recording.database,
    });

    expect(run).toEqual({
      runId: "run_1",
      attempt: 2,
      eval: AssessmentEval.Code,
      costNanoUsd: 5,
    });
  });

  test("queries the token's hash and the running status, never the plaintext", async () => {
    const recording = createRecordingDatabase(() => [
      { id: "run_1", attempt: 1, eval: AssessmentEval.Code, costNanoUsd: 0 },
    ]);

    await authenticateEvalRunToken({
      token: TOKEN,
      database: recording.database,
    });

    const [query] = recording.queries();
    const params = query === undefined ? [] : toWhereParams(query);
    expect(params).toContain(await toSha256Hex(TOKEN));
    expect(params).toContain(AssessmentEvalRunStatus.Running);
    expect(params).not.toContain(TOKEN);
  });

  test("an unknown or non-running token is rejected", async () => {
    const recording = createRecordingDatabase(() => []);

    await expect(
      authenticateEvalRunToken({ token: TOKEN, database: recording.database }),
    ).rejects.toBeInstanceOf(EvalRunNotAuthenticatedError);
  });

  test("an eval not allowed through the proxy is rejected", async () => {
    const recording = createRecordingDatabase(() => [
      {
        id: "run_1",
        attempt: 1,
        eval: AssessmentEval.AiCollaboration,
        costNanoUsd: 0,
      },
    ]);

    await expect(
      authenticateEvalRunToken({ token: TOKEN, database: recording.database }),
    ).rejects.toBeInstanceOf(EvalRunNotAuthenticatedError);
  });
});
