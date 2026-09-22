import { beforeEach, describe, expect, test, vi } from "vitest";
import { OPENROUTER_SYSTEM_ONE_PATH } from "@/lib/constants/openrouter";
import { DecisionQuestionType, LlmCallStage } from "@/lib/enums/ai";
import { DecisionCompletionError } from "@/lib/errors/ai";
import type { ChoiceDecisionInput } from "@/lib/types/ai";

const { post, recordLlmUsage } = vi.hoisted(() => ({
  post: vi.fn(),
  recordLlmUsage: vi.fn(),
}));

vi.mock("@/server/ai/openrouter", () => ({ openrouter: { post } }));

vi.mock("@/server/observability/record-llm-usage", () => ({ recordLlmUsage }));

const { createChoiceDecision } = await import("@/server/ai/decision-completion");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const INPUT: ChoiceDecisionInput = {
  model: "typesafe/jev-1.13",
  stage: LlmCallStage.ClaimTriage,
  state: "Claim: Go, 2022-2024.",
  question: {
    type: DecisionQuestionType.Choice,
    instructions: "Which verdict?",
    criteria: { unsupported: "no evidence", corroborated: "direct evidence" },
  },
};

// Shaped as OpenRouter documents the System One response.
function buildResponse(answer: unknown): unknown {
  return {
    id: "gen-1",
    model: "typesafe/jev-1.13",
    provider: "TypeSafe",
    answers: { decision: answer },
    usage: { input_tokens: 1_200, output_tokens: 0, cost: 0.0000504 },
  };
}

const UNSUPPORTED_ANSWER = {
  type: DecisionQuestionType.Choice,
  choice: "unsupported",
  probabilities: { unsupported: 0.93, corroborated: 0.07 },
  confidence: 0.81,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("createChoiceDecision", () => {
  beforeEach(() => {
    post.mockReset();
    recordLlmUsage.mockReset();
  });

  test("asks one question and reads the documented answer", async () => {
    post.mockResolvedValue(buildResponse(UNSUPPORTED_ANSWER));

    const result = await createChoiceDecision(INPUT);

    expect(post).toHaveBeenCalledWith(
      OPENROUTER_SYSTEM_ONE_PATH,
      expect.objectContaining({
        body: expect.objectContaining({
          model: INPUT.model,
          state: INPUT.state,
          questions: { decision: INPUT.question },
        }),
      }),
    );
    expect(result.answer).toEqual(UNSUPPORTED_ANSWER);
    expect(result.servingModel).toBe("typesafe/jev-1.13");
    expect(result.servingProvider).toBe("TypeSafe");
  });

  test("records usage under the caller's stage, in nano-dollars", async () => {
    post.mockResolvedValue(buildResponse(UNSUPPORTED_ANSWER));

    await createChoiceDecision(INPUT);

    expect(recordLlmUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        stage: LlmCallStage.ClaimTriage,
        modelId: "typesafe/jev-1.13",
        promptTokens: 1_200,
        completionTokens: 0,
        costNanoUsd: 50_400,
      }),
    );
  });

  test("an unreported cost is recorded as unknown, not as free", async () => {
    post.mockResolvedValue({
      model: "typesafe/jev-1.13",
      answers: { decision: UNSUPPORTED_ANSWER },
      usage: { input_tokens: 1_200, output_tokens: 0 },
    });

    const result = await createChoiceDecision(INPUT);

    expect(result.usage.costNanoUsd).toBeNull();
    expect(result.servingProvider).toBeNull();
  });

  test("an unreadable envelope throws before anything is recorded", async () => {
    post.mockResolvedValue({ error: { message: "overloaded" } });

    await expect(createChoiceDecision(INPUT)).rejects.toBeInstanceOf(
      DecisionCompletionError,
    );
    expect(recordLlmUsage).not.toHaveBeenCalled();
  });

  // Billed either way, so the ledger must hold it even though the call fails.
  test("a missing answer throws, but is still recorded", async () => {
    post.mockResolvedValue(buildResponse(undefined));

    await expect(createChoiceDecision(INPUT)).rejects.toBeInstanceOf(
      DecisionCompletionError,
    );
    expect(recordLlmUsage).toHaveBeenCalledOnce();
  });

  test("a pick that was never offered throws", async () => {
    post.mockResolvedValue(
      buildResponse({ ...UNSUPPORTED_ANSWER, choice: "contradicted" }),
    );

    await expect(createChoiceDecision(INPUT)).rejects.toBeInstanceOf(
      DecisionCompletionError,
    );
  });

  test("an inherited property name is not an offered option", async () => {
    post.mockResolvedValue(
      buildResponse({ ...UNSUPPORTED_ANSWER, choice: "toString" }),
    );

    await expect(createChoiceDecision(INPUT)).rejects.toBeInstanceOf(
      DecisionCompletionError,
    );
  });
});
