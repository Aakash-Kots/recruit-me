import { beforeEach, describe, expect, test, vi } from "vitest";
import { LlmCallStage } from "@/lib/enums/ai";
import type { OpenRouterUsage } from "@/lib/types/ai";

const { addEvalRunCost, recordLlmUsage } = vi.hoisted(() => ({
  addEvalRunCost: vi.fn(),
  recordLlmUsage: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/observability/record-llm-usage", () => ({ recordLlmUsage }));
vi.mock("@/server/services/assessment-evals/add-eval-run-cost", () => ({
  addEvalRunCost,
}));

const { recordEvalRunModelUsage } = await import(
  "@/server/services/assessment-evals/record-eval-run-model-usage"
);

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USAGE: OpenRouterUsage = {
  promptTokens: 1_000,
  completionTokens: 100,
  cachedPromptTokens: null,
  cacheWriteTokens: null,
  costNanoUsd: 7_000,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("recordEvalRunModelUsage", () => {
  beforeEach(() => {
    addEvalRunCost.mockReset();
    recordLlmUsage.mockReset();
  });

  test("ledgers the call once and adds its cost to the run", async () => {
    await recordEvalRunModelUsage({
      runId: "run_1",
      attempt: 2,
      modelId: "claude-sonnet-5-5",
      providerSlug: "anthropic",
      usage: USAGE,
    });

    expect(recordLlmUsage).toHaveBeenCalledExactlyOnceWith({
      stage: LlmCallStage.AssessmentEval,
      modelId: "claude-sonnet-5-5",
      providerSlug: "anthropic",
      ...USAGE,
    });
    expect(addEvalRunCost).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        runId: "run_1",
        attempt: 2,
        costNanoUsd: 7_000,
        modelId: "claude-sonnet-5-5",
        providerSlug: "anthropic",
      }),
    );
  });
});
