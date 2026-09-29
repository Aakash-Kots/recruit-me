import { MediaResolution } from "@google/genai";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { LlmCallStage } from "@/lib/enums/ai";
import {
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import {
  DecisionPointOutcome,
  DecisionPointSource,
  ObservationVisibility,
  ObservedActivity,
  ObservedApp,
  ObservedDecisionOutcome,
  RecordingObservationWindowOutcome,
  ReviewDepth,
} from "@/lib/enums/recording-observations";
import { GeminiCompletionError } from "@/lib/errors/ai";
import { recordingWindowObservationSchema, type RecordingWindowObservation } from "@/lib/schemas";
import type { OpenRouterUsage } from "@/lib/types/ai";
import type {
  RecordingObservationTuning,
  RecordingObservationWindowContext,
  UploadedWindowClip,
  UploadWindowClipsInput,
  VideoCompletionResult,
} from "@/lib/types/recording-observations";
import { at, SESSION_ID } from "./_recording-observation-fixtures";

const { createVideoCompletion, withUploadedWindowClips, loadRecordingObservationWindow, fakeDb } =
  vi.hoisted(() => ({
    createVideoCompletion: vi.fn(),
    withUploadedWindowClips: vi.fn(),
    loadRecordingObservationWindow: vi.fn(),
    fakeDb: { name: "db" },
  }));

vi.mock("@/server/ai/video-completion", () => ({ createVideoCompletion }));
vi.mock("@/server/services/recording-observations/with-uploaded-window-clips", () => ({
  withUploadedWindowClips,
}));
vi.mock("@/server/services/recording-observations/load-recording-observation-window", () => ({
  loadRecordingObservationWindow,
}));
vi.mock("@/server/db/client", () => ({ db: fakeDb }));

const { observeRecordingWindow } = await import(
  "@/server/services/recording-observations/observe-recording-window"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ObserveCallback = (clips: UploadedWindowClip[]) => Promise<unknown>;

type CompletionCall = {
  stage: LlmCallStage;
  systemPrompt: string;
  contextText: string;
  clips: UploadedWindowClip[];
  schema: unknown;
  tuning: RecordingObservationTuning | undefined;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ASSESSMENT_ID = "asm_1";

const WINDOW_KEY = "seg_0";

const RECORDED_BEFORE = new Date("2026-09-28T16:00:00.000Z");

const MODEL_ID = "gemini-3.8-flash";

const CONTEXT_TEXT = "<brief>\nRate limiter\n</brief>";

const WINDOW_CONTEXT: RecordingObservationWindowContext = {
  window: {
    key: WINDOW_KEY,
    ordinal: 1,
    startedAt: at(0),
    endedAt: at(60),
    clips: [
      {
        index: 1,
        segmentId: WINDOW_KEY,
        storageKey: "recordings/rec_1/seg_0.webm",
        mimeType: "video/webm",
        startedAt: at(0),
        endedAt: at(60),
      },
    ],
  },
  decisionPoints: [
    {
      key: "D1",
      windowKey: WINDOW_KEY,
      agentSessionId: SESSION_ID,
      askedAt: at(10),
      answeredAt: at(14),
      latencyMs: 4_000,
      visibleUntil: at(14),
      truncated: false,
      source: DecisionPointSource.Edit,
      toolName: "Edit",
      path: "src/limiter.ts",
      outcome: DecisionPointOutcome.Applied,
    },
  ],
  contextText: CONTEXT_TEXT,
};

const UPLOADED_CLIPS: UploadedWindowClip[] = [
  {
    segmentId: WINDOW_KEY,
    fileUri: "https://generativelanguage.googleapis.com/v1beta/files/a",
    mimeType: "video/webm",
    startedAt: at(0),
    endedAt: at(60),
  },
];

const OBSERVATION: RecordingWindowObservation = {
  steps: [
    {
      clip: 1,
      start: "00:00",
      end: "00:20",
      app: ObservedApp.Editor,
      activity: ObservedActivity.ReviewingAgentOutput,
      description: "read the diff",
    },
  ],
  decisions: [
    {
      key: "D1",
      reviewDepth: ReviewDepth.Read,
      onScreen: "the diff of src/limiter.ts",
      outcome: ObservedDecisionOutcome.Approved,
    },
  ],
  unhookedAgentMoments: [],
  saidAloud: [],
  notable: [],
  visibility: ObservationVisibility.Clear,
};

const FIRST_USAGE: OpenRouterUsage = {
  promptTokens: 1_000,
  completionTokens: 100,
  cachedPromptTokens: null,
  cacheWriteTokens: null,
  costNanoUsd: 5_000,
};

const SECOND_USAGE: OpenRouterUsage = {
  promptTokens: 1_200,
  completionTokens: 150,
  cachedPromptTokens: 400,
  cacheWriteTokens: null,
  costNanoUsd: 7_000,
};

const TUNING: RecordingObservationTuning = {
  windowSegments: 3,
  fps: 2,
  mediaResolution: MediaResolution.MEDIA_RESOLUTION_LOW,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A validated completion with the given answer and usage. */
function completion(
  data: RecordingWindowObservation,
  usage: OpenRouterUsage,
): VideoCompletionResult<RecordingWindowObservation> {
  return { data, modelId: MODEL_ID, usage };
}

/** Observe the default window. */
function observe(tuning?: RecordingObservationTuning) {
  return observeRecordingWindow({
    assessmentId: ASSESSMENT_ID,
    windowKey: WINDOW_KEY,
    recordedBefore: RECORDED_BEFORE,
    tuning,
  });
}

/** The input of the nth video call. */
function completionCall(index: number): CompletionCall {
  return createVideoCompletion.mock.calls[index]?.[0] as CompletionCall;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("observeRecordingWindow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadRecordingObservationWindow.mockResolvedValue(WINDOW_CONTEXT);
    withUploadedWindowClips.mockImplementation(
      (_input: UploadWindowClipsInput, callback: ObserveCallback) => callback(UPLOADED_CLIPS),
    );
  });

  test("a first-attempt answer is normalised and observed, billed at that call's usage", async () => {
    createVideoCompletion.mockResolvedValueOnce(completion(OBSERVATION, FIRST_USAGE));

    const result = await observe(TUNING);

    expect(result.outcome).toBe(RecordingObservationWindowOutcome.Observed);
    expect(result.modelId).toBe(MODEL_ID);
    expect(result.usage).toEqual(FIRST_USAGE);
    expect(result.observation).toMatchObject({
      windowKey: WINDOW_KEY,
      steps: [{ key: "O:1.1", startedAt: at(0).toISOString(), endedAt: at(20).toISOString() }],
      decisions: [
        { key: "O:1.2", decisionKey: "D1", reviewDepth: ReviewDepth.Read },
      ],
    });
    expect(createVideoCompletion).toHaveBeenCalledOnce();

    const call = completionCall(0);
    expect(call.stage).toBe(LlmCallStage.RecordingObservation);
    expect(call.clips).toBe(UPLOADED_CLIPS);
    expect(call.schema).toBe(recordingWindowObservationSchema);
    expect(call.tuning).toBe(TUNING);
    expect(call.contextText.startsWith(CONTEXT_TEXT)).toBe(true);
    expect(call.contextText).toContain("Answer every one of D1, once each.");
    expect(call.contextText).not.toContain("previous_answer_error");
  });

  test("loads the window under the watermark with the tuning's window size, and uploads its clips as screen segments", async () => {
    createVideoCompletion.mockResolvedValueOnce(completion(OBSERVATION, FIRST_USAGE));

    await observe(TUNING);

    expect(loadRecordingObservationWindow).toHaveBeenCalledWith({
      assessmentId: ASSESSMENT_ID,
      windowKey: WINDOW_KEY,
      recordedBefore: RECORDED_BEFORE,
      windowSegments: TUNING.windowSegments,
      database: fakeDb,
    });
    expect(withUploadedWindowClips.mock.calls[0]?.[0]).toEqual({
      segments: [
        {
          id: WINDOW_KEY,
          stream: AssessmentRecordingStream.Screen,
          status: AssessmentRecordingSegmentStatus.Uploaded,
          storageKey: "recordings/rec_1/seg_0.webm",
          mimeType: "video/webm",
          startedAt: at(0),
          endedAt: at(60),
        },
      ],
    });
  });

  test("an unusable answer is re-asked with its error, and both calls are billed", async () => {
    createVideoCompletion
      .mockRejectedValueOnce(
        new GeminiCompletionError("decisions.0.key: expected <string>", FIRST_USAGE),
      )
      .mockResolvedValueOnce(completion(OBSERVATION, SECOND_USAGE));

    const result = await observe();

    expect(result.outcome).toBe(RecordingObservationWindowOutcome.Observed);
    expect(createVideoCompletion).toHaveBeenCalledTimes(2);
    expect(completionCall(0).contextText).not.toContain("previous_answer_error");
    expect(completionCall(1).contextText).toContain(
      "<previous_answer_error>\nYour previous answer was rejected. Answer again in the required shape.\ndecisions.0.key: expected \\u003cstring\\u003e\n</previous_answer_error>",
    );
    expect(completionCall(1).systemPrompt).toBe(completionCall(0).systemPrompt);
    expect(result.usage).toEqual({
      promptTokens: 2_200,
      completionTokens: 250,
      cachedPromptTokens: 400,
      cacheWriteTokens: null,
      costNanoUsd: 12_000,
    });
  });

  test("a re-ask after an unbilled failure is billed at the answering call alone", async () => {
    createVideoCompletion
      .mockRejectedValueOnce(new GeminiCompletionError("no text"))
      .mockResolvedValueOnce(completion(OBSERVATION, SECOND_USAGE));

    const result = await observe();

    expect(result.usage).toEqual(SECOND_USAGE);
  });

  test("two unusable answers leave the window failed, not thrown, with both calls billed", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    createVideoCompletion
      .mockRejectedValueOnce(new GeminiCompletionError("first bad", FIRST_USAGE))
      .mockRejectedValueOnce(new GeminiCompletionError("second bad", SECOND_USAGE));

    const result = await observe();

    expect(result).toEqual({
      outcome: RecordingObservationWindowOutcome.Failed,
      observation: null,
      modelId: null,
      usage: {
        promptTokens: 2_200,
        completionTokens: 250,
        cachedPromptTokens: 400,
        cacheWriteTokens: null,
        costNanoUsd: 12_000,
      },
    });
    expect(createVideoCompletion).toHaveBeenCalledTimes(2);
    expect(consoleError).toHaveBeenCalledOnce();
    expect(String(consoleError.mock.calls[0]?.[0])).toContain("second bad");
    consoleError.mockRestore();
  });

  test("two unbilled failures report no usage", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    createVideoCompletion.mockRejectedValue(new GeminiCompletionError("no text"));

    const result = await observe();

    expect(result.outcome).toBe(RecordingObservationWindowOutcome.Failed);
    expect(result.usage).toBeNull();
    consoleError.mockRestore();
  });

  test("an answer that says the screen is unreadable is kept, but marked unreadable", async () => {
    createVideoCompletion.mockResolvedValueOnce(
      completion({ ...OBSERVATION, visibility: ObservationVisibility.Unreadable }, FIRST_USAGE),
    );

    const result = await observe();

    expect(result.outcome).toBe(RecordingObservationWindowOutcome.Unreadable);
    expect(result.observation?.visibility).toBe(ObservationVisibility.Unreadable);
    expect(result.usage).toEqual(FIRST_USAGE);
  });

  test("a window that no longer resolves is not found, and nothing is uploaded or asked", async () => {
    loadRecordingObservationWindow.mockResolvedValueOnce(null);

    const result = await observe();

    expect(result).toEqual({
      outcome: RecordingObservationWindowOutcome.WindowNotFound,
      observation: null,
      modelId: null,
      usage: null,
    });
    expect(withUploadedWindowClips).not.toHaveBeenCalled();
    expect(createVideoCompletion).not.toHaveBeenCalled();
  });

  test("a non-Gemini error propagates without a re-ask", async () => {
    createVideoCompletion.mockRejectedValueOnce(new Error("quota"));

    await expect(observe()).rejects.toThrow("quota");
    expect(createVideoCompletion).toHaveBeenCalledOnce();
  });
});
