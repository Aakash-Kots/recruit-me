import { describe, expect, test, vi } from "vitest";
import {
  AssessmentEvalRunStatus,
  CodeEvalIssueCategory,
  CodeEvalIssueConfidence,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import { CodeTaskType } from "@/lib/enums/assessments";
import {
  CodeEvalIssuesInputStatus,
  EvalIncidentKind,
} from "@/lib/enums/eval-incidents";
import { CriterionVerdict } from "@/lib/enums/success-criteria";
import type {
  CitationFailedEvalJudgement,
  CompletedEvalJudgement,
} from "@/lib/types/assessment-evals";
import {
  createRecordingDatabase,
  RecordedOperation,
} from "../_recording-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

const { storeEvalRunResult } = await import(
  "@/server/services/assessment-evals/store-eval-run-result"
);

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COMPLETED: CompletedEvalJudgement = {
  status: AssessmentEvalRunStatus.Completed,
  level: 3,
  summary: "Solid.",
  dimensions: [],
  strengths: [],
  concerns: [],
  promptVersion: 5,
  modelId: "model_1",
  providerSlug: null,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The `set` of the one update a judgement writes. */
async function storedSet(
  judgement: CompletedEvalJudgement | CitationFailedEvalJudgement,
): Promise<Record<string, unknown> | null> {
  const recording = createRecordingDatabase(() => []);
  await storeEvalRunResult({
    runId: "run_1",
    attempt: 1,
    judgement,
    database: recording.database,
  });
  const update = recording
    .queries()
    .find((query) => query.operation === RecordedOperation.Update);
  return update?.set ?? null;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("storeEvalRunResult", () => {
  test("writes a completed run's criteria verdicts", async () => {
    const criteria = [
      {
        id: "C1",
        verdict: CriterionVerdict.Missed,
        rationale: "No cap.",
        citations: [],
      },
    ];

    expect(await storedSet({ ...COMPLETED, criteria })).toMatchObject({
      criteria,
    });
  });

  test("clears criteria on a judgement without them, so a reclaimed run keeps none", async () => {
    expect(await storedSet(COMPLETED)).toMatchObject({ criteria: null });
  });

  test("writes a completed run's issues", async () => {
    const issues = [
      {
        id: "I1",
        title: "A full queue throws instead of waiting.",
        detail: "Bursts of jobs fail rather than queue.",
        category: CodeEvalIssueCategory.Defect,
        severity: CodeEvalIssueSeverity.High,
        confidence: CodeEvalIssueConfidence.Likely,
        citations: [
          {
            path: "src/queue.ts",
            startLine: 3,
            endLine: 3,
            quote: "throw new Error",
            headLines: ['    throw new Error("full");'],
          },
        ],
      },
    ];

    expect(await storedSet({ ...COMPLETED, issues })).toMatchObject({
      issues,
    });
  });

  test("clears issues on a judgement without them, so a reclaimed run keeps none", async () => {
    expect(await storedSet(COMPLETED)).toMatchObject({ issues: null });
  });

  test("stamps the code profile a run was graded with, on both outcomes", async () => {
    const codeProfile = {
      codeTaskType: CodeTaskType.BugFix,
      profileVersion: 1,
    };

    expect(await storedSet({ ...COMPLETED, codeProfile })).toMatchObject(
      codeProfile,
    );
    expect(
      await storedSet({
        status: AssessmentEvalRunStatus.CitationFailed,
        error: "Uncited.",
        promptVersion: 7,
        modelId: "model_1",
        providerSlug: null,
        codeProfile,
      }),
    ).toMatchObject(codeProfile);
  });

  test("writes no stamp for a judgement without a code profile", async () => {
    expect(await storedSet(COMPLETED)).toMatchObject({
      codeTaskType: null,
      profileVersion: null,
    });
  });

  test("writes a completed run's coverage and narrative and recording versions", async () => {
    const coverage = {
      incidentCount: 3,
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
      withoutFootageCount: 1,
      isTakeHome: false,
      unrecordedPromptCount: 0,
      unrecordedEditCount: 0,
      failedQuoteCount: 0,
      isCostCapReached: false,
      isPartialEvidence: false,
    };

    expect(
      await storedSet({
        ...COMPLETED,
        coverage,
        narrativePromptVersion: 1,
        recordingPromptVersion: 2,
      }),
    ).toMatchObject({
      coverage,
      narrativePromptVersion: 1,
      recordingPromptVersion: 2,
    });
  });

  test("clears coverage and both versions on a judgement without them", async () => {
    expect(await storedSet(COMPLETED)).toMatchObject({
      coverage: null,
      narrativePromptVersion: null,
      recordingPromptVersion: null,
    });
  });
});
