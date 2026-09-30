import { beforeEach, describe, expect, test, vi } from "vitest";
import { CODE_REVIEW_MAX_COST_NANO_USD } from "@/lib/constants/code-review";
import {
  AssessmentEval,
  EvalRunEventKind,
  EvalRunEventSource,
} from "@/lib/enums/assessment-evals";
import { CodeReviewSlotOutcome } from "@/lib/enums/code-review";
import { EvalRunNotAuthenticatedError } from "@/lib/errors/assessment-evals";

const { authenticateEvalRunTokenMock, recordEvalRunEventsMock } = vi.hoisted(
  () => ({
    authenticateEvalRunTokenMock: vi.fn(),
    recordEvalRunEventsMock: vi.fn(),
  }),
);

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock(
  "@/server/services/assessment-evals/authenticate-eval-run-token",
  () => ({
    authenticateEvalRunToken: authenticateEvalRunTokenMock,
  }),
);
vi.mock("@/server/services/assessment-evals/record-eval-run-events", () => ({
  recordEvalRunEvents: recordEvalRunEventsMock,
}));

const { evalRunEventRoutes } =
  await import("../../../server/routes/eval-run-events");

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PostInput = {
  body: unknown;
  token?: string | null;
};

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const OCCURRED_AT = "2026-09-30T10:00:00.000Z";

const FINISHED_BATCH = {
  events: [
    {
      seq: 7,
      occurredAt: OCCURRED_AT,
      payload: {
        kind: EvalRunEventKind.Finished,
        outcome: CodeReviewSlotOutcome.BudgetExhausted,
      },
    },
  ],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function authenticateWith(costNanoUsd: number): void {
  authenticateEvalRunTokenMock.mockResolvedValue({
    runId: "run_1",
    attempt: 2,
    eval: AssessmentEval.CodeQuality,
    costNanoUsd,
  });
}

function post({ body, token = "run-token" }: PostInput) {
  return Promise.resolve(
    evalRunEventRoutes.request("/events", {
      method: "POST",
      headers: {
        ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }),
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("eval run event ingest", () => {
  beforeEach(() => {
    authenticateEvalRunTokenMock.mockReset();
    recordEvalRunEventsMock.mockReset().mockResolvedValue(undefined);
    authenticateWith(0);
  });

  test("a request with no bearer is refused", async () => {
    const response = await post({ body: FINISHED_BATCH, token: null });

    expect(response.status).toBe(401);
    expect(recordEvalRunEventsMock).not.toHaveBeenCalled();
  });

  test("a token that authenticates no running run is refused", async () => {
    authenticateEvalRunTokenMock.mockRejectedValue(
      new EvalRunNotAuthenticatedError(),
    );

    const response = await post({ body: FINISHED_BATCH });

    expect(response.status).toBe(401);
    expect(recordEvalRunEventsMock).not.toHaveBeenCalled();
  });

  test("stores the batch against the token's run and attempt", async () => {
    const response = await post({ body: FINISHED_BATCH });

    expect(response.status).toBe(204);
    expect(recordEvalRunEventsMock).toHaveBeenCalledWith({
      events: [
        {
          runId: "run_1",
          attempt: 2,
          source: EvalRunEventSource.Runner,
          dedupeKey: "runner:7",
          payload: FINISHED_BATCH.events[0]?.payload,
          occurredAt: new Date(OCCURRED_AT),
        },
      ],
    });
  });

  test("a run that spent its budget can still say how it ended", async () => {
    authenticateWith(CODE_REVIEW_MAX_COST_NANO_USD);

    const response = await post({ body: FINISHED_BATCH });

    expect(response.status).toBe(204);
    expect(recordEvalRunEventsMock).toHaveBeenCalledOnce();
  });

  test("a resent batch keys its events the same, so storage skips them", async () => {
    await post({ body: FINISHED_BATCH });
    await post({ body: FINISHED_BATCH });

    const dedupeKeys = recordEvalRunEventsMock.mock.calls.map(
      ([input]) => input.events[0].dedupeKey,
    );
    expect(dedupeKeys).toEqual(["runner:7", "runner:7"]);
  });

  test("a server-only kind is refused before it is stored", async () => {
    const response = await post({
      body: {
        events: [
          {
            seq: 0,
            occurredAt: OCCURRED_AT,
            payload: { kind: EvalRunEventKind.Claimed },
          },
        ],
      },
    });

    expect(response.status).toBe(400);
    expect(recordEvalRunEventsMock).not.toHaveBeenCalled();
  });
});
