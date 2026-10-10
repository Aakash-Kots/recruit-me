import { beforeEach, describe, expect, test, vi } from "vitest";
import { STEERING_TEXT_CALL_RESERVE_NANO_USD } from "@/lib/constants/assessment-evals";
import { MODEL_ASSESSMENT_EVAL } from "@/lib/constants/models";
import { LlmCallStage, ReasoningEffort } from "@/lib/enums/ai";
import { EvalIncidentKind, TriState } from "@/lib/enums/eval-incidents";
import type { IncidentTextAnswers } from "@/lib/schemas";
import type {
  OpenRouterUsage,
  StructuredCompletionAttemptUsage,
} from "@/lib/types/ai";
import {
  largeChangeEvidence,
  storedIncident,
  testTamperingEvidence,
} from "./_incident-fixtures";

const {
  addEvalRunCost,
  createStructuredCompletion,
  listEvalIncidents,
  loadAssessmentBrief,
  readEvalRunBudget,
  setIncidentAnswers,
} = vi.hoisted(() => ({
  addEvalRunCost: vi.fn(),
  createStructuredCompletion: vi.fn(),
  listEvalIncidents: vi.fn(),
  loadAssessmentBrief: vi.fn(),
  readEvalRunBudget: vi.fn(),
  setIncidentAnswers: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/ai/structured-completion", () => ({
  createStructuredCompletion,
}));
vi.mock("@/server/services/assessment-evals/add-eval-run-cost", () => ({
  addEvalRunCost,
}));
vi.mock("@/server/services/assessment-evals/helpers", () => ({
  loadAssessmentBrief,
}));
vi.mock("@/server/services/assessment-evals/read-eval-run-budget", () => ({
  readEvalRunBudget,
}));
vi.mock("@/server/services/eval-incidents/list-eval-incidents", () => ({
  listEvalIncidents,
}));
vi.mock("@/server/services/eval-incidents/set-incident-answers", () => ({
  setIncidentAnswers,
}));

const { answerEvalIncidents } = await import(
  "@/server/services/eval-incidents/answer-eval-incidents"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompletionCallInput = {
  onAttemptUsage: (usage: StructuredCompletionAttemptUsage) => unknown;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const INPUT = { runId: "run-1", attempt: 2, assessmentId: "assessment-1" };

const BRIEF = "Removing the size assertion is fine; size is internal.";

const TAMPERING = storedIncident({
  key: "X1",
  start: 60,
  evidence: testTamperingEvidence(),
});

const LARGE = storedIncident({
  key: "X2",
  start: 120,
  evidence: largeChangeEvidence(),
});

const USAGE: OpenRouterUsage = {
  promptTokens: 1_000,
  completionTokens: 100,
  cachedPromptTokens: null,
  cacheWriteTokens: null,
  costNanoUsd: 7_000,
};

const ANSWERS: IncidentTextAnswers = {
  incidents: [
    {
      incidentKey: "X1",
      wasFault: null,
      namedFault: null,
      visibleInChange: null,
      askedForCheck: null,
      addressed: null,
      specific: null,
      claimedSuccess: null,
      justified: { value: TriState.Yes, quote: "not in the evidence" },
    },
  ],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

beforeEach(() => {
  vi.clearAllMocks();
  listEvalIncidents.mockResolvedValue([TAMPERING, LARGE]);
  loadAssessmentBrief.mockResolvedValue(BRIEF);
  readEvalRunBudget.mockResolvedValue({
    remainingNanoUsd: STEERING_TEXT_CALL_RESERVE_NANO_USD,
  });
  createStructuredCompletion.mockImplementation(
    async (input: CompletionCallInput) => {
      await input.onAttemptUsage({
        usage: USAGE,
        servingModel: "deepseek/a",
        servingProvider: "first",
      });
      await input.onAttemptUsage({
        usage: USAGE,
        servingModel: "deepseek/b",
        servingProvider: "second",
      });
      return {
        data: ANSWERS,
        servingModel: "deepseek/b",
        servingProvider: "second",
        attemptCount: 2,
        usage: USAGE,
      };
    },
  );
});

describe("answerEvalIncidents", () => {
  test("asks once, bills every attempt to the run, and writes the verified answers", async () => {
    const result = await answerEvalIncidents(INPUT);

    expect(createStructuredCompletion).toHaveBeenCalledTimes(1);
    expect(createStructuredCompletion).toHaveBeenCalledWith(
      expect.objectContaining({
        model: MODEL_ASSESSMENT_EVAL,
        stage: LlmCallStage.AssessmentEval,
        reasoningEffort: ReasoningEffort.Medium,
      }),
    );
    expect(addEvalRunCost.mock.calls.map(([call]) => call)).toEqual([
      {
        runId: "run-1",
        attempt: 2,
        costNanoUsd: 7_000,
        modelId: "deepseek/a",
        providerSlug: "first",
        database: {},
      },
      {
        runId: "run-1",
        attempt: 2,
        costNanoUsd: 7_000,
        modelId: "deepseek/b",
        providerSlug: "second",
        database: {},
      },
    ]);
    expect(setIncidentAnswers).toHaveBeenCalledWith({
      runId: "run-1",
      attempt: 2,
      writes: [
        {
          key: "X1",
          answers: {
            kind: EvalIncidentKind.TestTampering,
            justified: { value: TriState.Unclear, quote: null },
          },
        },
      ],
      database: {},
    });
    expect(result).toEqual({
      failedQuoteCount: 1,
      isCostCapReached: false,
      modelId: "deepseek/b",
      providerSlug: "second",
    });
  });

  test("a spent budget writes every question unclear with no call", async () => {
    readEvalRunBudget.mockResolvedValue({
      remainingNanoUsd: STEERING_TEXT_CALL_RESERVE_NANO_USD - 1,
    });

    const result = await answerEvalIncidents(INPUT);

    expect(createStructuredCompletion).not.toHaveBeenCalled();
    expect(addEvalRunCost).not.toHaveBeenCalled();
    expect(setIncidentAnswers).toHaveBeenCalledWith(
      expect.objectContaining({
        writes: [
          {
            key: "X1",
            answers: {
              kind: EvalIncidentKind.TestTampering,
              justified: { value: TriState.Unclear, quote: null },
            },
          },
        ],
      }),
    );
    expect(result).toEqual({
      failedQuoteCount: 0,
      isCostCapReached: true,
      modelId: null,
      providerSlug: null,
    });
  });

  test("a run with nothing to ask makes no call and writes nothing", async () => {
    listEvalIncidents.mockResolvedValue([LARGE]);

    const result = await answerEvalIncidents(INPUT);

    expect(loadAssessmentBrief).not.toHaveBeenCalled();
    expect(createStructuredCompletion).not.toHaveBeenCalled();
    expect(setIncidentAnswers).not.toHaveBeenCalled();
    expect(result).toEqual({
      failedQuoteCount: 0,
      isCostCapReached: false,
      modelId: null,
      providerSlug: null,
    });
  });
});
