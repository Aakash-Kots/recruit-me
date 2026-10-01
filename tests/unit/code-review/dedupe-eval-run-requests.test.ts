import { describe, expect, test } from "vitest";
import {
  CODE_REVIEW_BATCH_MAX_SIZE,
  CODE_REVIEW_SLOT_USERS,
} from "@/lib/constants/code-review";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { dedupeEvalRunRequests } from "@/lib/helpers/code-review/dedupe-eval-run-requests";
import type { AssessmentEvalRunRequestedEvent } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

function request(
  runId: string,
  attempt: number,
  evalName: AssessmentEval = AssessmentEval.Code,
): AssessmentEvalRunRequestedEvent {
  return { runId, attempt, eval: evalName, organizationId: "org_1" };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("dedupeEvalRunRequests", () => {
  test("a batch never outgrows the slot users one VM has", () => {
    expect(CODE_REVIEW_BATCH_MAX_SIZE).toBeLessThanOrEqual(
      CODE_REVIEW_SLOT_USERS.length,
    );
  });

  test("drops requests for other evals", () => {
    const kept = dedupeEvalRunRequests([
      request("run_1", 1),
      request("run_2", 1, AssessmentEval.EngineeringProcess),
    ]);

    expect(kept.map((kept) => kept.runId)).toEqual(["run_1"]);
  });

  test("keeps only the highest attempt of a re-run", () => {
    const kept = dedupeEvalRunRequests([
      request("run_1", 1),
      request("run_2", 1),
      request("run_1", 3),
      request("run_1", 2),
    ]);

    expect(kept).toEqual([request("run_2", 1), request("run_1", 3)]);
  });

  test("keeps the first of two identical requests", () => {
    const kept = dedupeEvalRunRequests([
      request("run_1", 1),
      request("run_1", 1),
    ]);

    expect(kept).toEqual([request("run_1", 1)]);
  });
});
