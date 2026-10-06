import { beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod/v4";
import { MODEL_RECORDING_OBSERVATION } from "@/lib/constants/models";
import { LlmCallStage, LlmProvider } from "@/lib/enums/ai";
import { GeminiCompletionError } from "@/lib/errors/ai";
import type { UploadedWindowClip } from "@/lib/types/recording-observations";

const { generateContent, recordLlmUsage } = vi.hoisted(() => ({
  generateContent: vi.fn(),
  recordLlmUsage: vi.fn(),
}));

vi.mock("@/server/ai/gemini", () => ({
  gemini: { models: { generateContent } },
}));
vi.mock("@/server/observability/record-llm-usage", () => ({ recordLlmUsage }));

const { createVideoCompletion } = await import("@/server/ai/video-completion");

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ANSWER_SCHEMA = z.object({ activity: z.string() });

const CLIP: UploadedWindowClip = {
  segmentId: "seg_0",
  fileUri: "uri:files/seg_0",
  mimeType: "video/webm",
  startedAt: new Date("2026-09-28T14:00:00.000Z"),
  endedAt: new Date("2026-09-28T14:01:00.000Z"),
};

const USAGE_METADATA = {
  promptTokenCount: 30_000,
  cachedContentTokenCount: 1_000,
  candidatesTokenCount: 500,
  thoughtsTokenCount: 200,
};

// 29k uncached at 750, 1k cached at 75, 700 output (thinking included) at 3750 nano-USD.
const EXPECTED_COST_NANO_USD = 29_000 * 750 + 1_000 * 75 + 700 * 3750;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function complete(clips: UploadedWindowClip[] = [CLIP]) {
  return createVideoCompletion({
    stage: LlmCallStage.RecordingObservation,
    systemPrompt: "Describe the screen.",
    contextText: "<telemetry/>",
    clips,
    schema: ANSWER_SCHEMA,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("createVideoCompletion", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("a valid answer is parsed, priced, and ledgered as a Gemini call", async () => {
    generateContent.mockResolvedValue({
      text: '{"activity":"reading the diff"}',
      modelVersion: "gemini-3.8-flash-001",
      usageMetadata: USAGE_METADATA,
    });

    const result = await complete();

    expect(result.data).toEqual({ activity: "reading the diff" });
    expect(result.usage).toEqual({
      promptTokens: 30_000,
      completionTokens: 700,
      cachedPromptTokens: 1_000,
      cacheWriteTokens: null,
      costNanoUsd: EXPECTED_COST_NANO_USD,
    });
    expect(recordLlmUsage).toHaveBeenCalledWith({
      stage: LlmCallStage.RecordingObservation,
      modelId: "gemini-3.8-flash-001",
      providerSlug: LlmProvider.Gemini,
      ...result.usage,
    });
  });

  test("the request carries the model, the system prompt, and a schema without $schema", async () => {
    generateContent.mockResolvedValue({
      text: '{"activity":"x"}',
      usageMetadata: USAGE_METADATA,
    });

    await complete();

    const [request] = generateContent.mock.calls[0] ?? [];
    expect(request.model).toBe(MODEL_RECORDING_OBSERVATION);
    expect(request.config.systemInstruction).toBe("Describe the screen.");
    expect(request.config.responseMimeType).toBe("application/json");
    expect(request.config.responseJsonSchema).not.toHaveProperty("$schema");
    expect(request.config.responseJsonSchema).toMatchObject({
      type: "object",
      properties: { activity: { type: "string" } },
      required: ["activity"],
    });
  });

  test("an answer that fails its schema throws, after the billed call is ledgered", async () => {
    generateContent.mockResolvedValue({
      text: '{"activity":7}',
      usageMetadata: USAGE_METADATA,
    });

    await expect(complete()).rejects.toBeInstanceOf(GeminiCompletionError);
    expect(recordLlmUsage).toHaveBeenCalledOnce();
  });

  test("an answer that is not JSON throws a typed error", async () => {
    generateContent.mockResolvedValue({
      text: "I watched the clip.",
      usageMetadata: USAGE_METADATA,
    });

    await expect(complete()).rejects.toBeInstanceOf(GeminiCompletionError);
  });

  test("an empty answer throws a typed error", async () => {
    generateContent.mockResolvedValue({
      text: undefined,
      candidates: [{ finishReason: "SAFETY" }],
      usageMetadata: USAGE_METADATA,
    });

    await expect(complete()).rejects.toThrow("finish reason SAFETY");
  });

  test("a response with no usage is ledgered with zero tokens and an unknown cost", async () => {
    generateContent.mockResolvedValue({ text: '{"activity":"x"}' });

    const result = await complete();

    expect(result.usage.promptTokens).toBe(0);
    expect(result.usage.completionTokens).toBe(0);
    expect(result.usage.costNanoUsd).toBeNull();
  });

  test("more clips than Gemini accepts in one request are refused before any call", async () => {
    await expect(
      complete(Array.from({ length: 11 }, () => CLIP)),
    ).rejects.toBeInstanceOf(GeminiCompletionError);
    expect(generateContent).not.toHaveBeenCalled();
  });
});
