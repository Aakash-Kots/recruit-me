import { describe, expect, test } from "vitest";
import { ASSESSMENT_EVAL_SUMMARY_MAX_CHARS } from "@/lib/constants/assessment-evals";
import {
  CODE_REVIEW_EVENT_BATCH_MAX,
  CODE_REVIEW_EVENT_MAX_SEQ,
} from "@/lib/constants/code-review";
import {
  CodeQualityDimension,
  EvalRunEventKind,
} from "@/lib/enums/assessment-evals";
import { evalRunEventBatchSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const OCCURRED_AT = "2026-09-30T10:00:00.000Z";

const RETRY = { kind: EvalRunEventKind.ModelRetry, attempt: 1 };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function batchOf(payload: unknown, seq = 0) {
  return { events: [{ seq, occurredAt: OCCURRED_AT, payload }] };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("evalRunEventBatchSchema", () => {
  test("accepts a reviewer's batch", () => {
    expect(evalRunEventBatchSchema.safeParse(batchOf(RETRY)).success).toBe(
      true,
    );
  });

  test.each([EvalRunEventKind.Claimed, EvalRunEventKind.SandboxStarted])(
    "refuses the server-only %s kind from a reviewer",
    (kind) => {
      expect(evalRunEventBatchSchema.safeParse(batchOf({ kind })).success).toBe(
        false,
      );
    },
  );

  test("refuses a capacity wait posing as the reviewer", () => {
    const payload = {
      kind: EvalRunEventKind.CapacityWaiting,
      round: 1,
      maxRounds: 30,
    };
    expect(evalRunEventBatchSchema.safeParse(batchOf(payload)).success).toBe(
      false,
    );
  });

  test("caps the seq a run may use", () => {
    expect(
      evalRunEventBatchSchema.safeParse(
        batchOf(RETRY, CODE_REVIEW_EVENT_MAX_SEQ - 1),
      ).success,
    ).toBe(true);
    expect(
      evalRunEventBatchSchema.safeParse(
        batchOf(RETRY, CODE_REVIEW_EVENT_MAX_SEQ),
      ).success,
    ).toBe(false);
  });

  test("takes between one event and the batch cap", () => {
    const eventsOf = (count: number) => ({
      events: Array.from({ length: count }, (_, seq) => ({
        seq,
        occurredAt: OCCURRED_AT,
        payload: RETRY,
      })),
    });
    expect(evalRunEventBatchSchema.safeParse(eventsOf(0)).success).toBe(false);
    expect(
      evalRunEventBatchSchema.safeParse(eventsOf(CODE_REVIEW_EVENT_BATCH_MAX))
        .success,
    ).toBe(true);
    expect(
      evalRunEventBatchSchema.safeParse(
        eventsOf(CODE_REVIEW_EVENT_BATCH_MAX + 1),
      ).success,
    ).toBe(false);
  });

  test("caps an accepted answer's summary and checks its dimension keys", () => {
    const acceptedWith = (summary: string, key: string) => ({
      kind: EvalRunEventKind.AnswerAccepted,
      level: 3,
      summary,
      dimensions: [{ key, level: 3 }],
    });
    const readability = CodeQualityDimension.Readability;
    expect(
      evalRunEventBatchSchema.safeParse(
        batchOf(acceptedWith("Solid.", readability)),
      ).success,
    ).toBe(true);
    expect(
      evalRunEventBatchSchema.safeParse(
        batchOf(
          acceptedWith(
            "x".repeat(ASSESSMENT_EVAL_SUMMARY_MAX_CHARS + 1),
            readability,
          ),
        ),
      ).success,
    ).toBe(false);
    expect(
      evalRunEventBatchSchema.safeParse(
        batchOf(acceptedWith("Solid.", "vibes")),
      ).success,
    ).toBe(false);
  });

  test("strips an accepted answer's rationales and citations", () => {
    const parsed = evalRunEventBatchSchema.parse(
      batchOf({
        kind: EvalRunEventKind.AnswerAccepted,
        level: 3,
        summary: "Solid.",
        rationale: "candidate-controlled prose",
        dimensions: [
          {
            key: CodeQualityDimension.Testing,
            level: 3,
            citations: [{ path: "src/app.ts" }],
          },
        ],
      }),
    );

    expect(JSON.stringify(parsed)).not.toMatch(/rationale|citations/);
  });
});
