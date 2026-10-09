import { beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod/v4";
import { LlmCallStage, MessageRole, ReasoningEffort } from "@/lib/enums/ai";
import type { StructuredCompletionInput } from "@/lib/types/ai";

const { create, recordLlmUsage } = vi.hoisted(() => ({
  create: vi.fn(),
  recordLlmUsage: vi.fn(),
}));

vi.mock("@/server/ai/openrouter", () => ({
  openrouter: { chat: { completions: { create } } },
}));
vi.mock("@/server/observability/record-llm-usage", () => ({ recordLlmUsage }));

const { createStructuredCompletion } = await import(
  "@/server/ai/structured-completion"
);

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const VERDICT_SCHEMA = z.object({ verdict: z.string() });

const INPUT: StructuredCompletionInput<
  z.infer<typeof VERDICT_SCHEMA>
> = {
  model: "anthropic/claude-sonnet-5-5",
  messages: [{ role: MessageRole.User, content: "Judge it." }],
  schema: VERDICT_SCHEMA,
  schemaName: "verdict",
  reasoningEffort: ReasoningEffort.Low,
  stage: LlmCallStage.AssessmentEval,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A completion whose message is `content`, costing `cost` credits. */
function completion(content: string, cost: number): unknown {
  return {
    model: "anthropic/claude-sonnet-5-5",
    provider: "Anthropic",
    choices: [{ finish_reason: "stop", message: { content } }],
    usage: { prompt_tokens: 1_000, completion_tokens: 50, cost },
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("createStructuredCompletion", () => {
  beforeEach(() => {
    create.mockReset();
    recordLlmUsage.mockReset();
  });

  test("reports every attempt's usage, schema retries included", async () => {
    create
      .mockReturnValueOnce(Promise.resolve(completion("not json", 0.001)))
      .mockReturnValueOnce(
        Promise.resolve(completion('{"verdict":"fine"}', 0.002)),
      );
    const onAttemptUsage = vi.fn().mockResolvedValue(undefined);

    const result = await createStructuredCompletion({
      ...INPUT,
      onAttemptUsage,
    });

    expect(result.data).toEqual({ verdict: "fine" });
    expect(recordLlmUsage).toHaveBeenCalledTimes(2);
    expect(onAttemptUsage).toHaveBeenCalledTimes(2);
    expect(onAttemptUsage).toHaveBeenNthCalledWith(1, {
      usage: expect.objectContaining({ costNanoUsd: 1_000_000 }),
      servingModel: "anthropic/claude-sonnet-5-5",
      servingProvider: "Anthropic",
    });
    expect(onAttemptUsage).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        usage: expect.objectContaining({ costNanoUsd: 2_000_000 }),
      }),
    );
  });

  test("runs without a callback", async () => {
    create.mockReturnValueOnce(
      Promise.resolve(completion('{"verdict":"fine"}', 0.002)),
    );

    const result = await createStructuredCompletion(INPUT);

    expect(result.attemptCount).toBe(1);
  });
});
