import { beforeEach, describe, expect, test, vi } from "vitest";
import { INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED } from "@/lib/constants/inngest-events";
import {
  AssessmentEval,
  AssessmentEvalRunStatus,
  CodeEvalIssueCategory,
  CodeEvalIssueConfidence,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import { CodeTaskType } from "@/lib/enums/assessments";
import { EvalRunNotRerunnableError } from "@/lib/errors/assessment-evals";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  withRecordedTransaction,
} from "../_recording-database";

const { inngestSendMock } = vi.hoisted(() => ({ inngestSendMock: vi.fn() }));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/inngest", () => ({ inngest: { send: inngestSendMock } }));

const { rerunEvalRun } = await import(
  "@/server/services/assessment-evals/rerun-eval-run"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** What the fake database holds for the run being re-run and its siblings. */
type RerunScenario = {
  eval: AssessmentEval;
  status: AssessmentEvalRunStatus;
  /** The Code run's status on the same head, or null when the head has none. */
  codeStatus: AssessmentEvalRunStatus | null;
};

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const HEAD_SHA = "a".repeat(40);
const ISSUE = {
  id: "I1",
  title: "A full queue throws instead of waiting.",
  detail: "Bursts of jobs fail rather than queue.",
  category: CodeEvalIssueCategory.Defect,
  severity: CodeEvalIssueSeverity.High,
  confidence: CodeEvalIssueConfidence.Likely,
  citations: [],
};
const COMPLETED_AT = new Date("2026-10-01T12:00:00Z");
const COVERAGE = { incidentCount: 4, failedQuoteCount: 1 };

function storedRun(scenario: RerunScenario) {
  return {
    id: "run_1",
    assessmentId: "asm_1",
    eval: scenario.eval,
    headSha: HEAD_SHA,
    status: scenario.status,
    attempt: 2,
    level: 3,
    summary: "Clear modules.",
    dimensions: [],
    strengths: [],
    concerns: [],
    issues: [ISSUE],
    criteria: null,
    promptVersion: 4,
    narrativePromptVersion: 1,
    recordingPromptVersion: 2,
    coverage: COVERAGE,
    codeTaskType: CodeTaskType.BugFix,
    profileVersion: 1,
    modelId: "deepseek/v4-pro",
    providerSlug: "deepinfra",
    costNanoUsd: 900_000_000,
    wasTruncated: false,
    unreviewedPaths: [],
    error: null,
    sessionRecordId: "record_1",
    upstreamAttempts: { [AssessmentEval.Code]: 1 },
    startedAt: new Date("2026-10-01T11:50:00Z"),
    completedAt: COMPLETED_AT,
  };
}

function recordRerun(scenario: RerunScenario) {
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation === RecordedOperation.Update) {
      return [{ id: "run_1" }];
    }
    if (query.operation !== RecordedOperation.Select) return [];
    if (query.transactionDepth === 1) {
      return [{ run: storedRun(scenario), organizationId: "org_1" }];
    }
    if (query.table === "assessment") {
      return [
        {
          organizationId: "org_1",
          evals: [AssessmentEval.Code, AssessmentEval.Steering],
        },
      ];
    }
    return [
      {
        runId: "run_1",
        eval: scenario.eval,
        status: AssessmentEvalRunStatus.Pending,
        attempt: 3,
      },
      ...(scenario.codeStatus === null || scenario.eval === AssessmentEval.Code
        ? []
        : [
            {
              runId: "run_code",
              eval: AssessmentEval.Code,
              status: scenario.codeStatus,
              attempt: 1,
            },
          ]),
    ];
  });
  return {
    queries: recording.queries,
    database: withRecordedTransaction(recording.database),
  };
}

const COMPLETED_CODE: RerunScenario = {
  eval: AssessmentEval.Code,
  status: AssessmentEvalRunStatus.Completed,
  codeStatus: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

beforeEach(() => {
  inngestSendMock.mockReset().mockResolvedValue(undefined);
});

describe("rerunEvalRun", () => {
  test("copies the replaced result and its stamps to the attempt history, once per attempt", async () => {
    const recording = recordRerun(COMPLETED_CODE);

    await rerunEvalRun({ runId: "run_1", database: recording.database });

    const insert = recording
      .queries()
      .find((query) => query.operation === RecordedOperation.Insert);
    expect(insert).toMatchObject({
      table: "assessment_eval_run_attempt",
      transactionDepth: 1,
      isConflictIgnored: true,
      conflictTarget: ["run_id", "attempt"],
      values: [
        {
          runId: "run_1",
          attempt: 2,
          status: AssessmentEvalRunStatus.Completed,
          level: 3,
          summary: "Clear modules.",
          issues: [ISSUE],
          promptVersion: 4,
          narrativePromptVersion: 1,
          recordingPromptVersion: 2,
          coverage: COVERAGE,
          codeTaskType: CodeTaskType.BugFix,
          profileVersion: 1,
          modelId: "deepseek/v4-pro",
          costNanoUsd: 900_000_000,
          sessionRecordId: "record_1",
          upstreamAttempts: { [AssessmentEval.Code]: 1 },
          completedAt: COMPLETED_AT,
        },
      ],
    });
  });

  test("resets the run for the next attempt in the same transaction, clearing its stamps and lineage", async () => {
    const recording = recordRerun(COMPLETED_CODE);

    const rerun = await rerunEvalRun({
      runId: "run_1",
      database: recording.database,
    });

    expect(rerun).toEqual({ runId: "run_1", attempt: 3 });
    const update = recording
      .queries()
      .find((query) => query.operation === RecordedOperation.Update);
    expect(update?.transactionDepth).toBe(1);
    expect(update?.set).toMatchObject({
      status: AssessmentEvalRunStatus.Pending,
      attempt: 3,
      level: null,
      issues: null,
      promptVersion: null,
      narrativePromptVersion: null,
      recordingPromptVersion: null,
      coverage: null,
      codeTaskType: null,
      profileVersion: null,
      sessionRecordId: null,
      upstreamAttempts: null,
    });
  });

  test("requests a run with no upstream straight away, after the reset commits", async () => {
    const recording = recordRerun(COMPLETED_CODE);

    await rerunEvalRun({ runId: "run_1", database: recording.database });

    expect(inngestSendMock).toHaveBeenCalledExactlyOnceWith({
      id: "eval-run-run_1-3",
      name: INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED,
      data: {
        runId: "run_1",
        eval: AssessmentEval.Code,
        organizationId: "org_1",
        attempt: 3,
      },
    });
    const chainRead = recording
      .queries()
      .filter((query) => query.transactionDepth === 0);
    expect(chainRead.map((query) => query.table)).toEqual([
      "assessment",
      "assessment_eval_run",
    ]);
  });

  test("leaves a Steering re-run pending while Code is still running", async () => {
    const recording = recordRerun({
      eval: AssessmentEval.Steering,
      status: AssessmentEvalRunStatus.Failed,
      codeStatus: AssessmentEvalRunStatus.Running,
    });

    const rerun = await rerunEvalRun({
      runId: "run_1",
      database: recording.database,
    });

    expect(rerun).toEqual({ runId: "run_1", attempt: 3 });
    expect(inngestSendMock).not.toHaveBeenCalled();
  });

  test("requests a Steering re-run once Code has finished", async () => {
    const recording = recordRerun({
      eval: AssessmentEval.Steering,
      status: AssessmentEvalRunStatus.Failed,
      codeStatus: AssessmentEvalRunStatus.Completed,
    });

    await rerunEvalRun({ runId: "run_1", database: recording.database });

    expect(inngestSendMock).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "eval-run-run_1-3" }),
    );
  });

  test("re-runs a Steering run that settled not assessable", async () => {
    const recording = recordRerun({
      eval: AssessmentEval.Steering,
      status: AssessmentEvalRunStatus.NotAssessable,
      codeStatus: AssessmentEvalRunStatus.Completed,
    });

    const rerun = await rerunEvalRun({
      runId: "run_1",
      database: recording.database,
    });

    expect(rerun).toEqual({ runId: "run_1", attempt: 3 });
    expect(inngestSendMock).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "eval-run-run_1-3" }),
    );
  });

  test("refuses a run that is not settled, writing no history", async () => {
    const recording = recordRerun({
      ...COMPLETED_CODE,
      status: AssessmentEvalRunStatus.Running,
    });

    await expect(
      rerunEvalRun({ runId: "run_1", database: recording.database }),
    ).rejects.toThrow(EvalRunNotRerunnableError);
    expect(
      recording
        .queries()
        .map((query) => query.operation)
        .filter((operation) => operation !== RecordedOperation.Select),
    ).toEqual([]);
    expect(inngestSendMock).not.toHaveBeenCalled();
  });
});
