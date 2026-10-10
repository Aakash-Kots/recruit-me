import { beforeEach, describe, expect, test, vi } from "vitest";
import {
  INCIDENT_RECORDING_PROMPT_VERSION,
  STEERING_NARRATIVE_PROMPT_VERSION,
  STEERING_PROMPT_VERSION,
} from "@/lib/constants/assessment-evals";
import { MODEL_ASSESSMENT_EVAL } from "@/lib/constants/models";
import {
  AssessmentEvalRunStatus,
  SteeringDimension,
} from "@/lib/enums/assessment-evals";
import { CaptureMetricName } from "@/lib/enums/capture";
import {
  CodeEvalIssuesInputStatus,
  EvalIncidentKind,
} from "@/lib/enums/eval-incidents";
import { ReviewDepth } from "@/lib/enums/recording-observations";
import type { StoredEvalDimensionRate } from "@/lib/types/assessment-evals";
import type {
  AnsweredEvalIncidents,
  BuiltEvalIncidents,
  LevelledSteeringRun,
  NarratedSteering,
  StoreSteeringResultInput,
} from "@/lib/types/eval-incidents";
import { largeChangeEvidence, storedIncident } from "./_incident-fixtures";
import { changeFootage, observedRecording } from "./_steering-fixtures";

const {
  announceEvalRunFinished,
  listEvalIncidents,
  loadRecordMetrics,
  storeEvalRunResult,
} = vi.hoisted(() => ({
  announceEvalRunFinished: vi.fn(),
  listEvalIncidents: vi.fn(),
  loadRecordMetrics: vi.fn(),
  storeEvalRunResult: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/assessment-evals/helpers", () => ({
  announceEvalRunFinished,
}));
vi.mock("@/server/services/assessment-evals/store-eval-run-result", () => ({
  storeEvalRunResult,
}));
vi.mock("@/server/services/capture-query/load-record-metrics", () => ({
  loadRecordMetrics,
}));
vi.mock("@/server/services/eval-incidents/list-eval-incidents", () => ({
  listEvalIncidents,
}));

const { storeSteeringResult } = await import(
  "@/server/services/eval-incidents/store-steering-result"
);

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RATE: StoredEvalDimensionRate = {
  good: 2,
  partial: 0,
  missed: 0,
  unknown: 0,
  excluded: 0,
  weightedScore: 1,
  counted: 2,
};

const BUILT: BuiltEvalIncidents = {
  incidentCount: 2,
  droppedByKind: {
    [EvalIncidentKind.ShippedIssue]: 0,
    [EvalIncidentKind.CaughtMistake]: 0,
    [EvalIncidentKind.AgentFailure]: 0,
    [EvalIncidentKind.FalseSuccess]: 0,
    [EvalIncidentKind.TestTampering]: 0,
    [EvalIncidentKind.LargeChange]: 0,
  },
  untracedIssueCount: 0,
  issueAuthors: {},
  codeIssuesStatus: CodeEvalIssuesInputStatus.Read,
};

const ANSWERED: AnsweredEvalIncidents = {
  failedQuoteCount: 1,
  isCostCapReached: false,
  modelId: "deepseek/answer",
  providerSlug: "answer-provider",
};

const LEVELS: LevelledSteeringRun = {
  status: AssessmentEvalRunStatus.Completed,
  level: 5,
  dimensions: [
    {
      key: SteeringDimension.Oversight,
      level: 5,
      rate: RATE,
      incidentKeys: ["X1", "X2"],
    },
  ],
  isPartialEvidence: false,
};

const NARRATIVE: NarratedSteering = {
  summary: "They reviewed every large change.",
  dimensions: [
    {
      key: SteeringDimension.Oversight,
      level: 5,
      rationale: "Read both changes.",
      citations: ["X1", "X2"],
      rate: RATE,
    },
  ],
  strengths: [{ text: "Read the change.", citations: ["X1"] }],
  concerns: [],
  modelId: "deepseek/narrative",
  providerSlug: "narrative-provider",
  isCostCapReached: false,
};

const INPUT: StoreSteeringResultInput = {
  runId: "run-1",
  attempt: 1,
  sessionRecordId: "record-1",
  built: BUILT,
  answered: ANSWERED,
  levels: LEVELS,
  narrative: NARRATIVE,
};

const WATCHED = storedIncident({
  key: "X1",
  start: 60,
  evidence: largeChangeEvidence(),
  recording: observedRecording(
    changeFootage({
      kind: EvalIncidentKind.LargeChange,
      reviewDepth: ReviewDepth.Read,
    }),
  ),
});

const UNWATCHED = storedIncident({
  key: "X2",
  start: 120,
  evidence: largeChangeEvidence({ verifiedBeforeNextPrompt: true }),
});

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

beforeEach(() => {
  vi.clearAllMocks();
  listEvalIncidents.mockResolvedValue([WATCHED, UNWATCHED]);
  loadRecordMetrics.mockResolvedValue({
    [CaptureMetricName.UnrecordedPromptCount]: 3,
  });
  storeEvalRunResult.mockResolvedValue(undefined);
  announceEvalRunFinished.mockResolvedValue(undefined);
});

describe("storeSteeringResult", () => {
  test("stores the levels, narrative, coverage and versions, then announces", async () => {
    await storeSteeringResult(INPUT);

    expect(storeEvalRunResult).toHaveBeenCalledWith({
      runId: "run-1",
      attempt: 1,
      judgement: {
        status: AssessmentEvalRunStatus.Completed,
        level: 5,
        summary: NARRATIVE.summary,
        dimensions: NARRATIVE.dimensions,
        strengths: NARRATIVE.strengths,
        concerns: [],
        issues: null,
        criteria: null,
        coverage: {
          incidentCount: 2,
          droppedByKind: BUILT.droppedByKind,
          untracedIssueCount: 0,
          issueAuthors: {},
          codeIssuesStatus: CodeEvalIssuesInputStatus.Read,
          withoutFootageCount: 1,
          isTakeHome: false,
          unrecordedPromptCount: 3,
          unrecordedEditCount: 0,
          failedQuoteCount: 1,
          isCostCapReached: false,
          isPartialEvidence: false,
        },
        narrativePromptVersion: STEERING_NARRATIVE_PROMPT_VERSION,
        recordingPromptVersion: INCIDENT_RECORDING_PROMPT_VERSION,
        promptVersion: STEERING_PROMPT_VERSION,
        modelId: "deepseek/narrative",
        providerSlug: "narrative-provider",
      },
      database: {},
    });
    expect(announceEvalRunFinished).toHaveBeenCalledWith({
      runId: "run-1",
      attempt: 1,
      database: {},
    });
    expect(storeEvalRunResult.mock.invocationCallOrder[0]).toBeLessThan(
      announceEvalRunFinished.mock.invocationCallOrder[0] ?? 0,
    );
  });

  test("never announces when the write throws", async () => {
    storeEvalRunResult.mockRejectedValue(new Error("write failed"));

    await expect(storeSteeringResult(INPUT)).rejects.toThrow("write failed");
    expect(announceEvalRunFinished).not.toHaveBeenCalled();
  });

  test("a capped narrative stamps the answer model and marks the cap", async () => {
    await storeSteeringResult({
      ...INPUT,
      narrative: {
        ...NARRATIVE,
        modelId: null,
        providerSlug: null,
        isCostCapReached: true,
      },
    });

    expect(storeEvalRunResult).toHaveBeenCalledWith(
      expect.objectContaining({
        judgement: expect.objectContaining({
          modelId: "deepseek/answer",
          providerSlug: "answer-provider",
          coverage: expect.objectContaining({ isCostCapReached: true }),
        }),
      }),
    );
  });

  test("a run no call served stamps the eval model and no recording version", async () => {
    listEvalIncidents.mockResolvedValue([UNWATCHED]);

    await storeSteeringResult({
      ...INPUT,
      answered: { ...ANSWERED, modelId: null, providerSlug: null },
      narrative: { ...NARRATIVE, modelId: null, providerSlug: null },
    });

    expect(storeEvalRunResult).toHaveBeenCalledWith(
      expect.objectContaining({
        judgement: expect.objectContaining({
          modelId: MODEL_ASSESSMENT_EVAL,
          providerSlug: null,
          recordingPromptVersion: null,
        }),
      }),
    );
  });
});
