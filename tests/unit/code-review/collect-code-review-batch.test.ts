import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
} from "@/lib/enums/assessment-evals";
import {
  CodeReviewSlotOutcome,
  CodeReviewSlotVerdictKind,
} from "@/lib/enums/code-review";
import {
  ReviewSandboxError,
  ReviewSandboxGoneError,
} from "@/lib/errors/code-review";
import type {
  ReviewSandbox,
  StartedCodeReviewSlot,
} from "@/lib/types/code-review";
import type { DbOrTransaction } from "@/server/db/client";

const connectReviewSandbox = vi.fn();
const killReviewSandbox = vi.fn();
const readCodeReviewSlot = vi.fn();
const readEvalRunProvenance = vi.fn();

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/sandbox/e2b-review-sandbox", () => ({
  connectReviewSandbox,
  killReviewSandbox,
}));
vi.mock("@/server/services/code-review/read-code-review-slot", () => ({
  readCodeReviewSlot,
}));
vi.mock("@/server/services/code-review/read-eval-run-provenance", () => ({
  readEvalRunProvenance,
}));

const { collectCodeReviewBatch } = await import(
  "@/server/services/code-review/collect-code-review-batch"
);

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const DATABASE = {} as DbOrTransaction;

const SLOTS: StartedCodeReviewSlot[] = [
  { runId: "run_1", attempt: 1, slotIndex: 0 },
  { runId: "run_2", attempt: 3, slotIndex: 1 },
];

const kill = vi.fn();

const SANDBOX = {
  providerSandboxId: "sbx_1",
  kill,
} as unknown as ReviewSandbox;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

beforeEach(() => {
  connectReviewSandbox.mockReset().mockResolvedValue(SANDBOX);
  killReviewSandbox.mockReset();
  kill.mockReset();
  readCodeReviewSlot.mockReset();
  readEvalRunProvenance.mockReset().mockResolvedValue({
    modelId: "model_1",
    providerSlug: null,
    successCriteria: null,
  });
});

describe("collectCodeReviewBatch", () => {
  test("a slot still running at the poll limit fails as timed out, beside one that spent its cap", async () => {
    readCodeReviewSlot.mockImplementation(async ({ slotIndex }) =>
      slotIndex === 0
        ? null
        : { outcome: CodeReviewSlotOutcome.BudgetExhausted, error: null },
    );

    const verdicts = await collectCodeReviewBatch({
      providerSandboxId: "sbx_1",
      slots: SLOTS,
      database: DATABASE,
    });

    expect(verdicts).toEqual([
      {
        runId: "run_1",
        attempt: 1,
        verdict: {
          kind: CodeReviewSlotVerdictKind.Failed,
          error: "The code review ran past its time limit.",
        },
      },
      {
        runId: "run_2",
        attempt: 3,
        verdict: {
          kind: CodeReviewSlotVerdictKind.Settled,
          settle: {
            status: AssessmentEvalRunStatus.NotAssessable,
            reason: AssessmentEvalSettleReason.CostCapReached,
          },
        },
      },
    ]);
  });

  test("a gone VM fails every slot", async () => {
    connectReviewSandbox.mockRejectedValue(new ReviewSandboxGoneError());

    const verdicts = await collectCodeReviewBatch({
      providerSandboxId: "sbx_1",
      slots: SLOTS,
      database: DATABASE,
    });

    expect(verdicts.map(({ runId, verdict }) => [runId, verdict.kind])).toEqual(
      [
        ["run_1", CodeReviewSlotVerdictKind.Failed],
        ["run_2", CodeReviewSlotVerdictKind.Failed],
      ],
    );
  });

  test("a transient failure throws for a retry and leaves the VM alive", async () => {
    readCodeReviewSlot.mockRejectedValue(new ReviewSandboxError("blip"));

    await expect(
      collectCodeReviewBatch({
        providerSandboxId: "sbx_1",
        slots: SLOTS,
        database: DATABASE,
      }),
    ).rejects.toThrow("blip");
    expect(kill).not.toHaveBeenCalled();
    expect(killReviewSandbox).not.toHaveBeenCalled();
  });
});
