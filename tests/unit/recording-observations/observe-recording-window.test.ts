import { MediaResolution } from "@google/genai";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { LlmCallStage } from "@/lib/enums/ai";
import {
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import {
  ObservationVisibility,
  ObservedActivity,
  ObservedApp,
  RecordingObservationWindowOutcome,
} from "@/lib/enums/recording-observations";
import {
  GeminiCompletionError,
  GeminiFileProcessingError,
} from "@/lib/errors/ai";
import {
  type RecordingObservation,
  recordingObservationSchema,
} from "@/lib/schemas";
import type { OpenRouterUsage } from "@/lib/types/ai";
import type {
  RecordingObservationTuning,
  RecordingObservationWindow,
  UploadedWindowClip,
  UploadWindowClipsInput,
  VideoCompletionResult,
} from "@/lib/types/recording-observations";
import { at } from "./_recording-observation-fixtures";

const { createVideoCompletion, withUploadedWindowClips } = vi.hoisted(() => ({
  createVideoCompletion: vi.fn(),
  withUploadedWindowClips: vi.fn(),
}));

vi.mock("@/server/ai/video-completion", () => ({ createVideoCompletion }));
vi.mock(
  "@/server/services/recording-observations/with-uploaded-window-clips",
  () => ({
    withUploadedWindowClips,
  }),
);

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

const WINDOW_KEY = "W1";

const MODEL_ID = "gemini-3.8-flash";

const CONTEXT_TEXT = "<brief>\nRate limiter\n</brief>";

const WINDOW: RecordingObservationWindow = {
  key: WINDOW_KEY,
  ordinal: 1,
  startedAt: at(0),
  endedAt: at(60),
  clips: [
    {
      index: 1,
      segmentId: "seg_0",
      storageKey: "recordings/rec_1/seg_0.webm",
      mimeType: "video/webm",
      startedAt: at(0),
      endedAt: at(60),
    },
  ],
};

const UPLOADED_CLIPS: UploadedWindowClip[] = [
  {
    segmentId: "seg_0",
    fileUri: "https://generativelanguage.googleapis.com/v1beta/files/a",
    mimeType: "video/webm",
    startedAt: at(0),
    endedAt: at(60),
  },
];

const OBSERVATION: RecordingObservation = {
  steps: [
    {
      clip: 1,
      start: "00:00",
      end: "00:20",
      app: ObservedApp.Editor,
      activity: ObservedActivity.ReviewingAgentOutput,
      description: "read the diff",
      turnKey: "E:turn_1",
    },
  ],
  unhookedAgentMoments: [],
  saidAloud: [],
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
  modelId: "gemini-test",
  fps: 2,
  mediaResolution: MediaResolution.MEDIA_RESOLUTION_LOW,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A validated completion with the given answer and usage. */
function completion(
  data: RecordingObservation,
  usage: OpenRouterUsage,
): VideoCompletionResult<RecordingObservation> {
  return { data, modelId: MODEL_ID, usage };
}

/** Observe the default window. */
function observe(tuning?: RecordingObservationTuning) {
  return observeRecordingWindow({
    assessmentId: ASSESSMENT_ID,
    window: WINDOW,
    contextText: CONTEXT_TEXT,
    contextTurnKeys: ["E:turn_1"],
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
    withUploadedWindowClips.mockImplementation(
      (_input: UploadWindowClipsInput, callback: ObserveCallback) =>
        callback(UPLOADED_CLIPS),
    );
  });

  test("a first-attempt answer is normalised and observed, billed at that call's usage", async () => {
    createVideoCompletion.mockResolvedValueOnce(
      completion(OBSERVATION, FIRST_USAGE),
    );

    const result = await observe(TUNING);

    expect(result.modelId).toBe(MODEL_ID);
    expect(result.usage).toEqual(FIRST_USAGE);
    expect(result.observation).toMatchObject({
      windowKey: WINDOW_KEY,
      outcome: RecordingObservationWindowOutcome.Observed,
      items: [
        {
          itemKey: "W1.1",
          rangeStart: at(0).toISOString(),
          rangeEnd: at(20).toISOString(),
          turnKey: "E:turn_1",
        },
      ],
    });
    expect(createVideoCompletion).toHaveBeenCalledOnce();

    const call = completionCall(0);
    expect(call.stage).toBe(LlmCallStage.RecordingObservation);
    expect(call.clips).toBe(UPLOADED_CLIPS);
    expect(call.schema).toBe(recordingObservationSchema);
    expect(call.tuning).toBe(TUNING);
    expect(call.contextText).toBe(CONTEXT_TEXT);
  });

  test("uploads the window's clips as screen segments", async () => {
    createVideoCompletion.mockResolvedValueOnce(
      completion(OBSERVATION, FIRST_USAGE),
    );

    await observe(TUNING);

    expect(withUploadedWindowClips.mock.calls[0]?.[0]).toEqual({
      segments: [
        {
          id: "seg_0",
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
        new GeminiCompletionError(
          "steps.0.clip: expected <number>",
          FIRST_USAGE,
        ),
      )
      .mockResolvedValueOnce(completion(OBSERVATION, SECOND_USAGE));

    const result = await observe();

    expect(result.observation.outcome).toBe(
      RecordingObservationWindowOutcome.Observed,
    );
    expect(createVideoCompletion).toHaveBeenCalledTimes(2);
    expect(completionCall(0).contextText).not.toContain(
      "previous_answer_error",
    );
    expect(completionCall(1).contextText).toContain(
      "<previous_answer_error>\nYour previous answer was rejected. Answer again in the required shape.\nsteps.0.clip: expected \\u003cnumber\\u003e\n</previous_answer_error>",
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
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    createVideoCompletion
      .mockRejectedValueOnce(
        new GeminiCompletionError("first bad", FIRST_USAGE),
      )
      .mockRejectedValueOnce(
        new GeminiCompletionError("second bad", SECOND_USAGE),
      );

    const result = await observe();

    expect(result).toEqual({
      observation: {
        windowKey: WINDOW_KEY,
        rangeStart: at(0).toISOString(),
        rangeEnd: at(60).toISOString(),
        outcome: RecordingObservationWindowOutcome.Failed,
        visibility: null,
        segmentCount: 1,
        items: [],
      },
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
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    createVideoCompletion.mockRejectedValue(
      new GeminiCompletionError("no text"),
    );

    const result = await observe();

    expect(result.observation.outcome).toBe(
      RecordingObservationWindowOutcome.Failed,
    );
    expect(result.usage).toBeNull();
    consoleError.mockRestore();
  });

  test("an answer that says the screen is unreadable is kept, but marked unreadable", async () => {
    createVideoCompletion.mockResolvedValueOnce(
      completion(
        { ...OBSERVATION, visibility: ObservationVisibility.Unreadable },
        FIRST_USAGE,
      ),
    );

    const result = await observe();

    expect(result.observation).toMatchObject({
      outcome: RecordingObservationWindowOutcome.Unreadable,
      visibility: ObservationVisibility.Unreadable,
      items: [],
    });
    expect(result.usage).toEqual(FIRST_USAGE);
  });

  test("a clip Gemini can't process leaves the window failed, not thrown", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    withUploadedWindowClips.mockRejectedValueOnce(
      new GeminiFileProcessingError(),
    );

    const result = await observe();

    expect(result.observation.outcome).toBe(
      RecordingObservationWindowOutcome.Failed,
    );
    expect(result.usage).toBeNull();
    expect(createVideoCompletion).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  test("a non-Gemini error propagates without a re-ask", async () => {
    createVideoCompletion.mockRejectedValueOnce(new Error("quota"));

    await expect(observe()).rejects.toThrow("quota");
    expect(createVideoCompletion).toHaveBeenCalledOnce();
  });
});
