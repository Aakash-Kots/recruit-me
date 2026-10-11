import { describe, expect, test } from "vitest";
import { AssessmentEvalRunStatus } from "@/lib/enums/assessment-evals";
import { AssessmentAnswerCardVariant } from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import {
  CriterionVerdict,
  SuccessCriterionPriority,
} from "@/lib/enums/success-criteria";
import { describeOutcomes } from "@/lib/helpers/assessments/describe-outcomes";
import type { SuccessCriterionSnapshot } from "@/lib/schemas";
import type {
  AssessmentEvalRunMeta,
  AssessmentEvalRunView,
  CriterionVerdictView,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const RUN_META: AssessmentEvalRunMeta = {
  runId: "run-1",
  attempt: 1,
  modelId: "model",
  providerSlug: "provider",
  promptVersion: 5,
  codeProfile: null,
  startedAt: new Date("2026-10-01T10:00:00Z"),
  completedAt: new Date("2026-10-01T10:05:00Z"),
  baseSha: "base",
  wasTruncated: false,
  unreviewedPaths: [],
  earlierAttempts: [],
  isUpstreamChanged: false,
  narrativePromptVersion: null,
  recordingPromptVersion: null,
  sessionRecordId: null,
  upstreamAttempts: null,
};

const CRITERIA: SuccessCriterionSnapshot = [
  {
    id: "C1",
    text: "Charges are idempotent.",
    priority: SuccessCriterionPriority.Must,
  },
  {
    id: "C2",
    text: "Refunds never exceed the charge.",
    priority: SuccessCriterionPriority.Must,
  },
  {
    id: "C3",
    text: "Bad input gets a 4xx.",
    priority: SuccessCriterionPriority.Should,
  },
  {
    id: "C4",
    text: "Lists paginate.",
    priority: SuccessCriterionPriority.Nice,
  },
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function verdictOf(
  id: string,
  verdict: CriterionVerdict,
): CriterionVerdictView {
  return { id, verdict, rationale: `${id} reasoning`, citations: [] };
}

function completedRun(
  criteria: CriterionVerdictView[] | null,
): AssessmentEvalRunView {
  return {
    ...RUN_META,
    status: AssessmentEvalRunStatus.Completed,
    isInCalibration: false,
    level: 3,
    levelLabel: "Competent",
    summary: "Clear modules.",
    dimensions: [],
    strengths: [],
    concerns: [],
    criteria,
    isPromptStale: false,
    coverage: null,
    incidents: [],
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describeOutcomes", () => {
  test("says no criteria were set when none were pinned", () => {
    expect(
      describeOutcomes({
        successCriteria: null,
        codeRun: completedRun(null),
        isStillWorking: false,
      }),
    ).toEqual({
      variant: AssessmentAnswerCardVariant.Pending,
      pill: { tone: StatusTone.Gray, label: "None set" },
      note: "No success criteria were set for this assessment.",
    });
  });

  test("waits for the review while the candidate is still working", () => {
    expect(
      describeOutcomes({
        successCriteria: CRITERIA,
        codeRun: null,
        isStillWorking: true,
      }),
    ).toMatchObject({
      variant: AssessmentAnswerCardVariant.Pending,
      pill: { label: "After review" },
    });
  });

  test("never promises a review that can no longer come", () => {
    expect(
      describeOutcomes({
        successCriteria: CRITERIA,
        codeRun: null,
        isStillWorking: false,
      }),
    ).toMatchObject({
      pill: { label: "Not run" },
      note: "No code review was run.",
    });
  });

  test.each([
    AssessmentEvalRunStatus.Pending,
    AssessmentEvalRunStatus.Running,
  ] as const)("reads %s as in review", (status) => {
    expect(
      describeOutcomes({
        successCriteria: CRITERIA,
        codeRun: { ...RUN_META, status },
        isStillWorking: false,
      }),
    ).toMatchObject({ pill: { tone: StatusTone.Amber, label: "In review" } });
  });

  test("shows the run's own error when the review failed", () => {
    expect(
      describeOutcomes({
        successCriteria: CRITERIA,
        codeRun: {
          ...RUN_META,
          status: AssessmentEvalRunStatus.Failed,
          error: "Model timed out.",
        },
        isStillWorking: false,
      }),
    ).toEqual({
      variant: AssessmentAnswerCardVariant.Pending,
      pill: { tone: StatusTone.Red, label: "Review failed" },
      note: "Model timed out.",
    });
  });

  test("shows the run's own reason when the code could not be assessed", () => {
    expect(
      describeOutcomes({
        successCriteria: CRITERIA,
        codeRun: {
          ...RUN_META,
          status: AssessmentEvalRunStatus.NotAssessable,
          reason: "Nothing was changed.",
        },
        isStillWorking: false,
      }),
    ).toMatchObject({
      pill: { label: "Not assessable" },
      note: "Nothing was changed.",
    });
  });

  test("leads with the musts and tallies each priority", () => {
    const reading = describeOutcomes({
      successCriteria: CRITERIA,
      codeRun: completedRun([
        verdictOf("C1", CriterionVerdict.Met),
        verdictOf("C2", CriterionVerdict.PartlyMet),
        verdictOf("C3", CriterionVerdict.Missed),
        verdictOf("C4", CriterionVerdict.Met),
      ]),
      isStillWorking: false,
    });
    expect(reading).toMatchObject({
      variant: AssessmentAnswerCardVariant.Content,
      pill: { tone: StatusTone.Amber, label: "Gaps" },
      answer: "1 of 2 must-haves met",
      tallies: [
        { tone: StatusTone.Gray, label: "Must 1/2 · 1 partly" },
        { tone: StatusTone.Gray, label: "Should 0/1" },
        { tone: StatusTone.Green, label: "Nice to have 1/1" },
      ],
      footnote: null,
    });
  });

  test("says every must-have was met when they all were", () => {
    expect(
      describeOutcomes({
        successCriteria: CRITERIA,
        codeRun: completedRun([
          verdictOf("C1", CriterionVerdict.Met),
          verdictOf("C2", CriterionVerdict.Met),
          verdictOf("C3", CriterionVerdict.Missed),
          verdictOf("C4", CriterionVerdict.Missed),
        ]),
        isStillWorking: false,
      }),
    ).toMatchObject({
      pill: { tone: StatusTone.Green, label: "Met" },
      answer: "All must-haves met",
    });
  });

  test("counts every criterion when none are musts", () => {
    const shoulds: SuccessCriterionSnapshot = CRITERIA.map((criterion) => ({
      ...criterion,
      priority: SuccessCriterionPriority.Should,
    }));
    expect(
      describeOutcomes({
        successCriteria: shoulds,
        codeRun: completedRun([
          verdictOf("C1", CriterionVerdict.Met),
          verdictOf("C2", CriterionVerdict.Met),
          verdictOf("C3", CriterionVerdict.Missed),
          verdictOf("C4", CriterionVerdict.NotApplicable),
        ]),
        isStillWorking: false,
      }),
    ).toMatchObject({
      answer: "2 of 3 criteria met",
      tallies: [{ label: "Should 2/3" }],
    });
  });

  test("leaves not applicable criteria out of every count", () => {
    const reading = describeOutcomes({
      successCriteria: CRITERIA,
      codeRun: completedRun([
        verdictOf("C1", CriterionVerdict.Met),
        verdictOf("C2", CriterionVerdict.NotApplicable),
        verdictOf("C3", CriterionVerdict.NotApplicable),
        verdictOf("C4", CriterionVerdict.Met),
      ]),
      isStillWorking: false,
    });
    expect(reading).toMatchObject({
      answer: "All must-haves met",
      tallies: [{ label: "Must 1/1" }, { label: "Nice to have 1/1" }],
    });
  });

  test("reads criteria the run holds no verdict for as unverified, in pinned order", () => {
    const reading = describeOutcomes({
      successCriteria: CRITERIA,
      codeRun: completedRun([
        verdictOf("C3", CriterionVerdict.Met),
        verdictOf("C1", CriterionVerdict.Met),
      ]),
      isStillWorking: false,
    });
    if (reading.variant !== AssessmentAnswerCardVariant.Content) {
      throw new Error("expected a graded reading");
    }
    expect(reading.rows.map((row) => [row.id, row.verdict])).toEqual([
      ["C1", CriterionVerdict.Met],
      ["C2", CriterionVerdict.Unverified],
      ["C3", CriterionVerdict.Met],
      ["C4", CriterionVerdict.Unverified],
    ]);
    expect(reading.footnote).toBe("2 couldn't be verified");
    expect(reading.answer).toBe("1 of 2 must-haves met");
  });
});
