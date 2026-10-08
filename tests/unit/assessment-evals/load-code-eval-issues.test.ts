import { describe, expect, test, vi } from "vitest";
import {
  AssessmentEvalRunStatus,
  CodeEvalIssueCategory,
  CodeEvalIssueConfidence,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import { CodeEvalIssuesInputStatus } from "@/lib/enums/eval-incidents";
import type { StoredCodeEvalIssue } from "@/lib/schemas";
import type { DbOrTransaction } from "@/server/db/client";
import { createRecordingDatabase } from "../_recording-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

const { loadCodeEvalIssues } = await import(
  "@/server/services/assessment-evals/load-code-eval-issues"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The Code run row the fake database holds, or null for none. */
type StoredCodeRun = {
  status: AssessmentEvalRunStatus;
  attempt: number;
  issues: StoredCodeEvalIssue[] | null;
} | null;

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const ISSUE: StoredCodeEvalIssue = {
  id: "I1",
  title: "A full queue throws instead of waiting.",
  detail: "Bursts of jobs fail rather than queue.",
  category: CodeEvalIssueCategory.Defect,
  severity: CodeEvalIssueSeverity.High,
  confidence: CodeEvalIssueConfidence.Likely,
  citations: [],
};

function databaseHolding(run: StoredCodeRun): DbOrTransaction {
  return createRecordingDatabase(() => (run === null ? [] : [run])).database;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("loadCodeEvalIssues", () => {
  test("a head with no Code run has Code not enabled", async () => {
    await expect(
      loadCodeEvalIssues({
        assessmentId: "asm_1",
        headSha: "a".repeat(40),
        database: databaseHolding(null),
      }),
    ).resolves.toEqual({ status: CodeEvalIssuesInputStatus.NotEnabled });
  });

  test("a completed run's issues are read, with its attempt", async () => {
    await expect(
      loadCodeEvalIssues({
        assessmentId: "asm_1",
        headSha: "a".repeat(40),
        database: databaseHolding({
          status: AssessmentEvalRunStatus.Completed,
          attempt: 2,
          issues: [ISSUE],
        }),
      }),
    ).resolves.toEqual({
      status: CodeEvalIssuesInputStatus.Read,
      attempt: 2,
      issues: [ISSUE],
    });
  });

  test("a completed run from before issues were stored is stale", async () => {
    await expect(
      loadCodeEvalIssues({
        assessmentId: "asm_1",
        headSha: "a".repeat(40),
        database: databaseHolding({
          status: AssessmentEvalRunStatus.Completed,
          attempt: 1,
          issues: null,
        }),
      }),
    ).resolves.toEqual({ status: CodeEvalIssuesInputStatus.Stale, attempt: 1 });
  });

  test.each(
    Object.values(AssessmentEvalRunStatus).filter(
      (status) => status !== AssessmentEvalRunStatus.Completed,
    ),
  )("a %s run left no issues to read", async (status) => {
    await expect(
      loadCodeEvalIssues({
        assessmentId: "asm_1",
        headSha: "a".repeat(40),
        database: databaseHolding({ status, attempt: 3, issues: [ISSUE] }),
      }),
    ).resolves.toEqual({ status: CodeEvalIssuesInputStatus.Missing, attempt: 3 });
  });
});
