import { beforeEach, describe, expect, test, vi } from "vitest";
import { AI_COLLABORATION_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import { AssessmentEnvironment } from "@/lib/enums/assessments";
import {
  AiCollaborationDimension,
  AssessmentEvalRunStatus,
} from "@/lib/enums/assessment-evals";
import { EvalNoSessionDigestsError } from "@/lib/errors/assessment-evals";
import type { AiCollaborationDigest, AiCollaborationJudgeOutput } from "@/lib/schemas";
import type {
  AiCollaborationDigestedSession,
  AiCollaborationInputs,
  AiCollaborationTurnFeatures,
} from "@/lib/types/assessment-evals";

const { createStructuredCompletion, loadAiCollaborationInputs, resolveEvalEvidenceKeys } =
  vi.hoisted(() => ({
    createStructuredCompletion: vi.fn(),
    loadAiCollaborationInputs: vi.fn(),
    resolveEvalEvidenceKeys: vi.fn(),
  }));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/ai/structured-completion", () => ({
  createStructuredCompletion,
}));
vi.mock("@/server/services/assessment-evals/load-ai-collaboration-inputs", () => ({
  loadAiCollaborationInputs,
}));
vi.mock("@/server/services/assessment-evals/resolve-eval-evidence-keys", () => ({
  resolveEvalEvidenceKeys,
}));

const { judgeAiCollaboration } = await import(
  "@/server/services/assessment-evals/judge-ai-collaboration"
);

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const PROMPT = "E:evt_1";
const REPLY = "M:ses_1#3";
const INVENTED = "E:evt_invented";

const DIGEST: AiCollaborationDigest = {
  goal: "Add the queue.",
  asks: [{ text: "Asked for backoff.", citations: [PROMPT] }],
  checks: [{ text: "Asked the agent to explain.", citations: [REPLY] }],
  overrides: [],
  failures: [],
  injectionNotes: [],
};

const DIGESTED_SESSION: AiCollaborationDigestedSession = {
  agentSessionId: "ses_1",
  promptCount: 3,
  windowCount: 1,
  digestedWindowCount: 1,
  omittedWindowCount: 0,
  isRolledUp: true,
  digest: DIGEST,
};

const SESSION_COUNTS = {
  omittedSessionCount: 0,
  unpromptedSessionCount: 1,
  promptCount: 4,
};

const JUDGE_INPUT = {
  runId: "run_1",
  attempt: 1,
  assessmentId: "asmt_1",
  sessions: [
    DIGESTED_SESSION,
    {
      agentSessionId: "ses_2",
      promptCount: 1,
      windowCount: 1,
      digestedWindowCount: 0,
      omittedWindowCount: 0,
      isRolledUp: false,
    },
  ],
  sessionCounts: SESSION_COUNTS,
};

const NO_TURN_FEATURES: AiCollaborationTurnFeatures = {
  promptCount: 0,
  medianPromptChars: 0,
  shortPromptCount: 0,
  pastedPromptCount: 0,
  fileNamingPromptCount: 0,
  planPromptCount: 0,
  editTurnCount: 0,
  checkedEditTurnCount: 0,
  interruptedTurnCount: 0,
  failedTurnCount: 0,
  agentToolCallCount: 0,
  agentToolErrorCount: 0,
  candidateCommandCount: 0,
  candidateVerifyCommandCount: 0,
};

/** The loaded inputs holding `digests`, with every other block empty. */
function buildInputs(digests: AiCollaborationDigestedSession[]): AiCollaborationInputs {
  return {
    briefTitle: "Retry queue",
    briefBody: "Build a retry queue.",
    environment: AssessmentEnvironment.OwnHarness,
    digests,
    metrics: null,
    turnFeatures: { sessions: [], totals: NO_TURN_FEATURES },
    editRetention: null,
    narrative: null,
    coverage: {
      ...SESSION_COUNTS,
      undigestedSessionCount: JUDGE_INPUT.sessions.length - digests.length,
      undigestedWindowCount: 0,
    },
  };
}

/** An answer whose verification dimension cites `verificationCitations`. */
function buildAnswer(verificationCitations: string[]): AiCollaborationJudgeOutput {
  return {
    level: 3,
    summary: "Briefed the agent well.",
    dimensions: [
      {
        key: AiCollaborationDimension.PromptClarityAndContext,
        level: 4,
        rationale: "Specific asks.",
        citations: [PROMPT],
      },
      {
        key: AiCollaborationDimension.TaskDecomposition,
        level: 3,
        rationale: "Two steps.",
        citations: [PROMPT],
      },
      {
        key: AiCollaborationDimension.VerificationOfAiOutput,
        level: 3,
        rationale: "Asked for an explanation.",
        citations: verificationCitations,
      },
      {
        key: AiCollaborationDimension.SteeringAndRecovery,
        level: 3,
        rationale: "No failures to recover from.",
        citations: [REPLY],
      },
    ],
    strengths: [{ text: "Clear brief.", citations: [PROMPT] }],
    concerns: [{ text: "Invented.", citations: [INVENTED] }],
  };
}

/** A completion answering `data` from a named model and provider. */
function completionOf(data: AiCollaborationJudgeOutput) {
  return { data, servingModel: "judge-model", servingProvider: "judge-provider" };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("judgeAiCollaboration", () => {
  beforeEach(() => {
    createStructuredCompletion.mockReset();
    loadAiCollaborationInputs.mockReset().mockResolvedValue(buildInputs([DIGESTED_SESSION]));
    resolveEvalEvidenceKeys.mockReset().mockResolvedValue([]);
  });

  test("completes from the stored session digests of this run attempt", async () => {
    createStructuredCompletion.mockResolvedValue(completionOf(buildAnswer([REPLY])));

    const judgement = await judgeAiCollaboration(JUDGE_INPUT);

    expect(judgement).toMatchObject({
      status: AssessmentEvalRunStatus.Completed,
      promptVersion: AI_COLLABORATION_PROMPT_VERSION,
      modelId: "judge-model",
      providerSlug: "judge-provider",
      concerns: [],
    });
    expect(loadAiCollaborationInputs).toHaveBeenCalledWith(
      expect.objectContaining({
        runId: "run_1",
        attempt: 1,
        sessions: JUDGE_INPUT.sessions,
        sessionCounts: SESSION_COUNTS,
      }),
    );
    expect(resolveEvalEvidenceKeys).toHaveBeenCalledWith(
      expect.objectContaining({ keys: expect.not.arrayContaining([INVENTED]) }),
    );
  });

  test("retries once, naming a dimension left uncited", async () => {
    createStructuredCompletion
      .mockResolvedValueOnce(completionOf(buildAnswer([INVENTED])))
      .mockResolvedValueOnce(completionOf(buildAnswer([REPLY])));

    const judgement = await judgeAiCollaboration(JUDGE_INPUT);

    expect(judgement.status).toBe(AssessmentEvalRunStatus.Completed);
    const retryMessages = createStructuredCompletion.mock.calls[1]?.[0].messages;
    expect(retryMessages[1].content).toContain(
      AiCollaborationDimension.VerificationOfAiOutput,
    );
  });

  test("settles as citation_failed after a second uncited answer", async () => {
    createStructuredCompletion.mockResolvedValue(completionOf(buildAnswer([INVENTED])));

    const judgement = await judgeAiCollaboration(JUDGE_INPUT);

    expect(judgement).toMatchObject({
      status: AssessmentEvalRunStatus.CitationFailed,
      error: expect.stringContaining("the sessions"),
    });
    expect(createStructuredCompletion).toHaveBeenCalledTimes(2);
  });

  test("throws without a model call when no session digest was stored", async () => {
    loadAiCollaborationInputs.mockResolvedValue(buildInputs([]));

    await expect(judgeAiCollaboration(JUDGE_INPUT)).rejects.toBeInstanceOf(
      EvalNoSessionDigestsError,
    );
    expect(createStructuredCompletion).not.toHaveBeenCalled();
  });
});
