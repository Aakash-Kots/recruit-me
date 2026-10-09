import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  INCIDENT_RECORDING_PROMPT_VERSION,
  STEERING_TEXT_CALL_RESERVE_NANO_USD,
} from "@/lib/constants/assessment-evals";
import { DEFAULT_RECORDING_OBSERVATION_TUNING } from "@/lib/constants/recording-observation-media";
import { LlmCallStage, LlmProvider } from "@/lib/enums/ai";
import {
  EvalIncidentKind,
  IncidentRecordingStatus,
  TriState,
} from "@/lib/enums/eval-incidents";
import {
  ObservationVisibility,
  ObservedApp,
  ReviewDepth,
} from "@/lib/enums/recording-observations";
import {
  GeminiCompletionError,
  GeminiFileProcessingError,
} from "@/lib/errors/ai";
import { toIncidentWindow } from "@/lib/helpers/eval-incidents/incident-clips";
import type {
  IncidentClipAnswer,
  StoredIncidentRecordingWindow,
} from "@/lib/schemas";
import type { OpenRouterUsage } from "@/lib/types/ai";
import type {
  IncidentRecordingWrite,
  IncidentWindowPlan,
  ObserveIncidentClipInput,
} from "@/lib/types/eval-incidents";
import type {
  ObservableRecordingSegment,
  UploadedWindowClip,
  VideoCompletionResult,
} from "@/lib/types/recording-observations";
import { at, coverage } from "../capture-query/_capture-view-fixtures";
import {
  recordingSegment,
  shippedIssueEvidence,
  storedIncident,
  toIncidentRecord,
} from "./_incident-fixtures";

const {
  addEvalRunCost,
  createVideoCompletion,
  loadIncidentWindows,
  loadObservationSegments,
  readEvalRunBudget,
  setIncidentRecording,
  withUploadedWindowClips,
} = vi.hoisted(() => ({
  addEvalRunCost: vi.fn(),
  createVideoCompletion: vi.fn(),
  loadIncidentWindows: vi.fn(),
  loadObservationSegments: vi.fn(),
  readEvalRunBudget: vi.fn(),
  setIncidentRecording: vi.fn(),
  withUploadedWindowClips: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/ai/video-completion", () => ({ createVideoCompletion }));
vi.mock(
  "@/server/services/recording-observations/with-uploaded-window-clips",
  () => ({ withUploadedWindowClips }),
);
vi.mock("@/server/services/eval-incidents/helpers", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/server/services/eval-incidents/helpers")
  >()),
  loadIncidentWindows,
}));
vi.mock("@/server/services/capture-annotations/helpers", () => ({
  loadObservationSegments,
}));
vi.mock("@/server/services/assessment-evals/read-eval-run-budget", () => ({
  readEvalRunBudget,
}));
vi.mock("@/server/services/assessment-evals/add-eval-run-cost", () => ({
  addEvalRunCost,
}));
vi.mock("@/server/services/eval-incidents/set-incident-recording", () => ({
  setIncidentRecording,
}));

const { observeIncidentClip } = await import(
  "@/server/services/eval-incidents/observe-incident-clip"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ObserveCallback = (clips: UploadedWindowClip[]) => Promise<unknown>;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MODEL_ID = "gemini-3.5-flash-lite-001";

const USAGE: OpenRouterUsage = {
  promptTokens: 1_000,
  completionTokens: 100,
  cachedPromptTokens: null,
  cacheWriteTokens: null,
  costNanoUsd: 5_000,
};

const ANSWER: IncidentClipAnswer = {
  incidents: [
    {
      incidentKey: "X1",
      visibility: ObservationVisibility.Clear,
      onScreen: [ObservedApp.Editor],
      reviewDepth: { value: ReviewDepth.Read, clip: 2, offset: "00:50" },
      ranCode: { value: TriState.No, clip: null, offset: null },
      howNoticed: null,
      sawFailure: null,
      response: null,
    },
  ],
  spokenAloud: [],
};

const STORED_WINDOW: StoredIncidentRecordingWindow = {
  windowStart: at(100).toISOString(),
  windowEnd: at(170).toISOString(),
  windowCapped: false,
  inUnrecordedStretch: false,
};

const OBSERVE_INPUT: ObserveIncidentClipInput = {
  runId: "run_1",
  attempt: 1,
  sessionRecordId: "record_1",
  assessmentId: "asm_1",
  clipKey: "K1",
  incidentKeys: ["X1"],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One shipped issue watched 100 s to 170 s, over fully covered minute segments. */
async function loadPlan(): Promise<IncidentWindowPlan> {
  const record = await toIncidentRecord({
    mediaCoverage: [coverage({ id: "cov-1", start: 0, end: 600 })],
  });
  const incidents = [
    storedIncident({
      key: "X1",
      start: 100,
      evidence: shippedIssueEvidence({ nextPromptAt: at(170).toISOString() }),
    }),
  ];
  return {
    incidents,
    record,
    metrics: {},
    windows: incidents.map((incident) => toIncidentWindow({ incident, record })),
  };
}

/** A validated completion with the default answer. */
function completion(): VideoCompletionResult<IncidentClipAnswer> {
  return { data: ANSWER, modelId: MODEL_ID, usage: USAGE };
}

/** The recordings the nth write stored. */
function written(index = 0): IncidentRecordingWrite[] {
  return setIncidentRecording.mock.calls[index]?.[0]?.recordings ?? [];
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("observeIncidentClip", () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    for (const mock of [
      addEvalRunCost,
      createVideoCompletion,
      loadIncidentWindows,
      loadObservationSegments,
      readEvalRunBudget,
      setIncidentRecording,
      withUploadedWindowClips,
    ]) {
      mock.mockReset();
    }
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    loadIncidentWindows.mockResolvedValue(await loadPlan());
    loadObservationSegments.mockResolvedValue(
      Array.from({ length: 5 }, (_, index) =>
        recordingSegment({ id: `seg-${index}`, start: index * 60 }),
      ),
    );
    readEvalRunBudget.mockResolvedValue({
      spentNanoUsd: 0,
      remainingNanoUsd: 2_000_000_000,
    });
    withUploadedWindowClips.mockImplementation(
      (_input: unknown, observe: ObserveCallback) => observe([]),
    );
  });

  test("uploads the clip's segments, bills the call and stores the answers", async () => {
    createVideoCompletion.mockResolvedValue(completion());

    await observeIncidentClip(OBSERVE_INPUT);

    expect(
      withUploadedWindowClips.mock.calls[0]?.[0].segments.map(
        (segment: ObservableRecordingSegment) => segment.id,
      ),
    ).toEqual(["seg-1", "seg-2"]);
    expect(createVideoCompletion).toHaveBeenCalledWith(
      expect.objectContaining({ stage: LlmCallStage.AssessmentEval }),
    );
    expect(addEvalRunCost).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        runId: "run_1",
        attempt: 1,
        costNanoUsd: 5_000,
        modelId: MODEL_ID,
        providerSlug: LlmProvider.Gemini,
      }),
    );
    expect(written()).toEqual([
      {
        key: "X1",
        recording: {
          ...STORED_WINDOW,
          status: IncidentRecordingStatus.Observed,
          visibility: ObservationVisibility.Clear,
          onScreen: [ObservedApp.Editor],
          answers: {
            kind: EvalIncidentKind.ShippedIssue,
            reviewDepth: {
              value: ReviewDepth.Read,
              moment: { key: "M:X1:01", at: at(170).toISOString() },
            },
            ranCode: { value: TriState.No, moment: null },
          },
          spokenAloud: [],
          modelId: MODEL_ID,
          promptVersion: INCIDENT_RECORDING_PROMPT_VERSION,
        },
      },
    ]);
  });

  test("re-asks once after an unusable answer, billing both attempts", async () => {
    createVideoCompletion
      .mockRejectedValueOnce(
        new GeminiCompletionError("incidents: expected array", USAGE),
      )
      .mockResolvedValueOnce(completion());

    await observeIncidentClip(OBSERVE_INPUT);

    expect(createVideoCompletion).toHaveBeenCalledTimes(2);
    expect(createVideoCompletion.mock.calls[1]?.[0].contextText).toContain(
      "incidents: expected array",
    );
    expect(addEvalRunCost).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        modelId: DEFAULT_RECORDING_OBSERVATION_TUNING.modelId,
        providerSlug: LlmProvider.Gemini,
      }),
    );
    expect(addEvalRunCost).toHaveBeenCalledTimes(2);
    expect(written()[0]?.recording.status).toBe(
      IncidentRecordingStatus.Observed,
    );
  });

  test("two unusable answers leave the incidents failed", async () => {
    createVideoCompletion.mockRejectedValue(
      new GeminiCompletionError("no text", null),
    );

    await observeIncidentClip(OBSERVE_INPUT);

    expect(addEvalRunCost).not.toHaveBeenCalled();
    expect(written()).toEqual([
      {
        key: "X1",
        recording: { ...STORED_WINDOW, status: IncidentRecordingStatus.Failed },
      },
    ]);
  });

  test("a spent budget skips the clip before anything is uploaded", async () => {
    readEvalRunBudget.mockResolvedValue({
      spentNanoUsd: 2_000_000_000,
      remainingNanoUsd: STEERING_TEXT_CALL_RESERVE_NANO_USD - 1,
    });

    await observeIncidentClip(OBSERVE_INPUT);

    expect(withUploadedWindowClips).not.toHaveBeenCalled();
    expect(written()[0]?.recording.status).toBe(
      IncidentRecordingStatus.SkippedCostCap,
    );
  });

  test("a budget spent by the first attempt skips the re-ask", async () => {
    readEvalRunBudget
      .mockResolvedValueOnce({ spentNanoUsd: 0, remainingNanoUsd: 2_000_000_000 })
      .mockResolvedValueOnce({ spentNanoUsd: 2_000_000_000, remainingNanoUsd: 0 });
    createVideoCompletion.mockRejectedValue(
      new GeminiCompletionError("no text", USAGE),
    );

    await observeIncidentClip(OBSERVE_INPUT);

    expect(createVideoCompletion).toHaveBeenCalledOnce();
    expect(written()[0]?.recording.status).toBe(
      IncidentRecordingStatus.SkippedCostCap,
    );
  });

  test("a clip that no longer cuts the same incidents fails without a call", async () => {
    await observeIncidentClip({ ...OBSERVE_INPUT, clipKey: "K2" });

    expect(withUploadedWindowClips).not.toHaveBeenCalled();
    expect(written()[0]?.recording.status).toBe(IncidentRecordingStatus.Failed);
  });

  test("a segment Gemini can't process leaves the incidents failed", async () => {
    withUploadedWindowClips.mockRejectedValue(new GeminiFileProcessingError());

    await observeIncidentClip(OBSERVE_INPUT);

    expect(written()[0]?.recording.status).toBe(IncidentRecordingStatus.Failed);
  });

  test("any other error propagates, so the step retries", async () => {
    createVideoCompletion.mockRejectedValue(new Error("quota"));

    await expect(observeIncidentClip(OBSERVE_INPUT)).rejects.toThrow("quota");
    expect(setIncidentRecording).not.toHaveBeenCalled();
  });
});
