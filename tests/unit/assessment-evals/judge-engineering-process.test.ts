import { beforeEach, describe, expect, test, vi } from "vitest";
import { ENGINEERING_PROCESS_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import {
  AssessmentEvalRunStatus,
  EngineeringProcessDimension,
  EvidenceKeyRejection,
} from "@/lib/enums/assessment-evals";
import type { UntimedEngineeringProcessJudgeOutput } from "@/lib/schemas";
import { buildInputs, shaOf } from "./_engineering-process-fixtures";

const { createStructuredCompletion, loadEngineeringProcessInputs, resolveEvalEvidenceKeys } =
  vi.hoisted(() => ({
    createStructuredCompletion: vi.fn(),
    loadEngineeringProcessInputs: vi.fn(),
    resolveEvalEvidenceKeys: vi.fn(),
  }));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/ai/structured-completion", () => ({
  createStructuredCompletion,
}));
vi.mock("@/server/services/assessment-evals/load-engineering-process-inputs", () => ({
  loadEngineeringProcessInputs,
}));
vi.mock("@/server/services/assessment-evals/resolve-eval-evidence-keys", () => ({
  resolveEvalEvidenceKeys,
}));

const { judgeEngineeringProcess } = await import(
  "@/server/services/assessment-evals/judge-engineering-process"
);

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const COMMIT_A = `C:${shaOf("a")}`;
const COMMIT_B = `C:${shaOf("b")}`;
const INVENTED_COMMIT = `C:${shaOf("f")}`;

const JUDGE_INPUT = {
  assessmentId: "asmt_1",
  submissionShas: [shaOf("a"), shaOf("b")],
  totalCommitCount: 2,
};

/** An untimed answer whose commit-hygiene dimension cites `hygieneCitations`. */
function buildAnswer(hygieneCitations: string[]): UntimedEngineeringProcessJudgeOutput {
  return {
    level: 3,
    summary: "Worked in steps.",
    dimensions: [
      {
        key: EngineeringProcessDimension.IncrementalProgress,
        level: 4,
        rationale: "Two working steps.",
        citations: [COMMIT_A, COMMIT_B],
      },
      {
        key: EngineeringProcessDimension.CommitHygiene,
        level: 3,
        rationale: "Plain messages.",
        citations: hygieneCitations,
      },
      {
        key: EngineeringProcessDimension.Prioritisation,
        level: 3,
        rationale: "Core first.",
        citations: ["T:submitted", "P:3"],
      },
    ],
    strengths: [{ text: "Scoped pull request.", citations: ["P:3"] }],
    concerns: [{ text: "Invented.", citations: [INVENTED_COMMIT] }],
  };
}

/** A completion answering `data` from a named model and provider. */
function completionOf(data: UntimedEngineeringProcessJudgeOutput) {
  return { data, servingModel: "judge-model", servingProvider: "judge-provider" };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("judgeEngineeringProcess", () => {
  beforeEach(() => {
    createStructuredCompletion.mockReset();
    loadEngineeringProcessInputs.mockReset().mockResolvedValue(buildInputs());
    resolveEvalEvidenceKeys.mockReset().mockResolvedValue([]);
  });

  test("completes with the unshown keys dropped and the serving model recorded", async () => {
    createStructuredCompletion.mockResolvedValue(completionOf(buildAnswer([COMMIT_A])));

    const judgement = await judgeEngineeringProcess(JUDGE_INPUT);

    expect(judgement).toMatchObject({
      status: AssessmentEvalRunStatus.Completed,
      promptVersion: ENGINEERING_PROCESS_PROMPT_VERSION,
      modelId: "judge-model",
      providerSlug: "judge-provider",
      concerns: [],
    });
    expect(createStructuredCompletion).toHaveBeenCalledTimes(1);
    // Only shown keys reach the database; the invented commit is rejected before it.
    expect(resolveEvalEvidenceKeys).toHaveBeenCalledWith(
      expect.objectContaining({
        keys: expect.not.arrayContaining([INVENTED_COMMIT]),
      }),
    );
  });

  test("retries once, naming a dimension left with only a typed-in key", async () => {
    createStructuredCompletion
      .mockResolvedValueOnce(completionOf(buildAnswer(["P:99"])))
      .mockResolvedValueOnce(completionOf(buildAnswer([COMMIT_B])));

    const judgement = await judgeEngineeringProcess(JUDGE_INPUT);

    expect(judgement.status).toBe(AssessmentEvalRunStatus.Completed);
    expect(createStructuredCompletion).toHaveBeenCalledTimes(2);
    const retryMessages = createStructuredCompletion.mock.calls[1]?.[0].messages;
    expect(retryMessages[1].content).toContain(
      `"P:99" · ${EvidenceKeyRejection.NotShown}`,
    );
    expect(retryMessages[1].content).toContain(EngineeringProcessDimension.CommitHygiene);
  });

  test("drops a shown key the database could not find", async () => {
    resolveEvalEvidenceKeys.mockResolvedValue([COMMIT_B]);
    createStructuredCompletion.mockResolvedValue(
      completionOf(buildAnswer([COMMIT_A, COMMIT_B])),
    );

    const judgement = await judgeEngineeringProcess(JUDGE_INPUT);

    expect(judgement.status).toBe(AssessmentEvalRunStatus.Completed);
    if (judgement.status !== AssessmentEvalRunStatus.Completed) return;
    expect(judgement.dimensions[0]?.citations).toEqual([COMMIT_A]);
    expect(judgement.dimensions[1]?.citations).toEqual([COMMIT_A]);
  });

  test("fails on citations after the second uncited answer", async () => {
    createStructuredCompletion.mockResolvedValue(
      completionOf(buildAnswer([INVENTED_COMMIT])),
    );

    const judgement = await judgeEngineeringProcess(JUDGE_INPUT);

    expect(judgement).toMatchObject({
      status: AssessmentEvalRunStatus.CitationFailed,
      modelId: "judge-model",
    });
    if (judgement.status !== AssessmentEvalRunStatus.CitationFailed) return;
    expect(judgement.error).toContain(EngineeringProcessDimension.CommitHygiene);
    expect(createStructuredCompletion).toHaveBeenCalledTimes(2);
  });
});
