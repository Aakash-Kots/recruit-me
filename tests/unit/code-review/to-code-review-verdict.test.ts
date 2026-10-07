import { describe, expect, test } from "vitest";
import { CODE_EVAL_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import { CODE_EVAL_PROFILES } from "@/lib/constants/code-eval-profiles";
import {
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
  CodeDimension,
  CodeEvalIssueCategory,
  CodeEvalIssueConfidence,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import { CodeTaskType } from "@/lib/enums/assessments";
import {
  CodeReviewSlotOutcome,
  CodeReviewSlotVerdictKind,
} from "@/lib/enums/code-review";
import {
  CriterionVerdict,
  SuccessCriterionPriority,
} from "@/lib/enums/success-criteria";
import { toCodeReviewVerdict } from "@/lib/helpers/code-review/to-code-review-verdict";
import type {
  CodeEvalAgentIssue,
  CodeLineCitation,
  CodeEvalAgentOutput,
  CodeReviewCitedFiles,
  CodeReviewSlotReport,
  SuccessCriterionSnapshot,
} from "@/lib/schemas";
import type { CodeReviewSlotResult } from "@/lib/types/code-review";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JudgedDimension = {
  key: CodeDimension;
  level: number;
};

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const QUEUE_SOURCE = [
  "export class Queue {",
  "  private items: Job[] = [];",
  "  push(job: Job) {",
  "    if (this.items.length >= this.limit) throw new QueueFullError();",
  "    this.items.push(job);",
  "  }",
  "}",
  "",
].join("\n");

const CITED_FILES: CodeReviewCitedFiles = {
  "src/queue.ts": {
    content: QUEUE_SOURCE,
    changedRanges: [{ start: 3, end: 5 }],
  },
};

const GOOD: CodeLineCitation = {
  path: "src/queue.ts",
  startLine: 4,
  endLine: 4,
  quote: "if (this.items.length >= this.limit) throw new QueueFullError();",
};

const INVENTED: CodeLineCitation = {
  ...GOOD,
  quote: "this line is not in the file at all",
};

const PROVENANCE = {
  modelId: "served-model",
  providerSlug: "served-provider",
  successCriteria: null,
  codeTaskType: null,
};

/** Every dimension of a task type's profile, judged at one level. */
function judgedAt(
  codeTaskType: CodeTaskType,
  level: number,
): readonly JudgedDimension[] {
  return CODE_EVAL_PROFILES[codeTaskType].dimensions.map(({ key }) => ({
    key,
    level,
  }));
}

const CRITERIA: SuccessCriterionSnapshot = [
  {
    id: "C1",
    text: "The queue is bounded.",
    priority: SuccessCriterionPriority.Must,
  },
  { id: "C2", text: "Jobs retry.", priority: SuccessCriterionPriority.Should },
  { id: "C3", text: "Jobs persist.", priority: SuccessCriterionPriority.Nice },
];

function buildOutput(
  citation: CodeLineCitation,
  judged: readonly JudgedDimension[] = judgedAt(CodeTaskType.General, 4),
): CodeEvalAgentOutput {
  return {
    summary: "A bounded queue.",
    dimensions: judged.map(({ key, level }) => ({
      key,
      level,
      rationale: "Clear.",
      citations: [citation],
    })),
    strengths: [{ text: "Enforces its limit.", citations: [citation] }],
    issues: [],
  };
}

function issueOf(
  title: string,
  severity: CodeEvalIssueSeverity,
  confidence: CodeEvalIssueConfidence,
): CodeEvalAgentIssue {
  return {
    title,
    detail: "Why it matters.",
    category: CodeEvalIssueCategory.Defect,
    severity,
    confidence,
    citations: [GOOD],
  };
}

/** The completed judgement for an answer carrying these issues. */
function completedWithIssues(issues: CodeEvalAgentIssue[]) {
  const verdict = toCodeReviewVerdict({
    result: completedResult({ output: { ...buildOutput(GOOD), issues } }),
    ...PROVENANCE,
  });
  if (
    verdict.kind !== CodeReviewSlotVerdictKind.Judged ||
    verdict.judgement.status !== AssessmentEvalRunStatus.Completed
  ) {
    throw new Error("not completed");
  }
  return verdict.judgement;
}

function buildReport(
  overrides: Partial<CodeReviewSlotReport>,
): CodeReviewSlotReport {
  return {
    output: buildOutput(GOOD),
    attempts: 1,
    steps: 6,
    wasCapped: false,
    openedPaths: ["src/queue.ts"],
    scopePaths: ["src/queue.ts", "src/unopened.ts"],
    mergeBaseSha: "b".repeat(40),
    ...overrides,
  };
}

function completedResult(
  overrides: Partial<CodeReviewSlotReport> = {},
): CodeReviewSlotResult {
  return {
    outcome: CodeReviewSlotOutcome.Completed,
    report: buildReport(overrides),
    citedFiles: CITED_FILES,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCodeReviewVerdict", () => {
  test("a verified answer is a completed judgement with the served provenance", () => {
    const verdict = toCodeReviewVerdict({
      result: completedResult(),
      ...PROVENANCE,
    });

    expect(verdict.kind).toBe(CodeReviewSlotVerdictKind.Judged);
    if (verdict.kind !== CodeReviewSlotVerdictKind.Judged) return;
    expect(verdict.judgement).toMatchObject({
      status: AssessmentEvalRunStatus.Completed,
      level: 4,
      promptVersion: CODE_EVAL_PROMPT_VERSION,
      modelId: "served-model",
      providerSlug: "served-provider",
      codeProfile: { codeTaskType: CodeTaskType.General, profileVersion: 1 },
    });
  });

  test("the level is computed from the profile's weights, whatever level the model gave", () => {
    const [diagnosis, ...rest] = judgedAt(CodeTaskType.BugFix, 2);
    if (diagnosis === undefined) throw new Error("no diagnosis");
    const verdict = toCodeReviewVerdict({
      result: completedResult({
        output: {
          ...buildOutput(GOOD, [{ ...diagnosis, level: 5 }, ...rest]),
          level: 1,
        },
      }),
      ...PROVENANCE,
      codeTaskType: CodeTaskType.BugFix,
    });

    if (verdict.kind !== CodeReviewSlotVerdictKind.Judged)
      throw new Error("not judged");
    expect(verdict.judgement).toMatchObject({
      status: AssessmentEvalRunStatus.Completed,
      level: 3,
      codeProfile: { codeTaskType: CodeTaskType.BugFix, profileVersion: 1 },
    });
  });

  test("General's dimensions on a bug-fix run are citation-failed, stamped with the bug-fix profile", () => {
    const verdict = toCodeReviewVerdict({
      result: completedResult(),
      ...PROVENANCE,
      codeTaskType: CodeTaskType.BugFix,
    });

    if (verdict.kind !== CodeReviewSlotVerdictKind.Judged)
      throw new Error("not judged");
    expect(verdict.judgement).toMatchObject({
      status: AssessmentEvalRunStatus.CitationFailed,
      error: expect.stringContaining("did not match the contract"),
      codeProfile: { codeTaskType: CodeTaskType.BugFix, profileVersion: 1 },
    });
  });

  test("the scope is the merge base, the cap flag and every scope path never opened", () => {
    const verdict = toCodeReviewVerdict({
      result: completedResult({ wasCapped: true }),
      ...PROVENANCE,
    });

    if (verdict.kind !== CodeReviewSlotVerdictKind.Judged)
      throw new Error("not judged");
    expect(verdict.scope).toEqual({
      baseSha: "b".repeat(40),
      wasTruncated: true,
      unreviewedPaths: ["src/unopened.ts"],
    });
  });

  test("an answer that breaks the schema is citation-failed", () => {
    const verdict = toCodeReviewVerdict({
      result: completedResult({ output: { level: 9 } }),
      ...PROVENANCE,
    });

    if (verdict.kind !== CodeReviewSlotVerdictKind.Judged)
      throw new Error("not judged");
    expect(verdict.judgement.status).toBe(
      AssessmentEvalRunStatus.CitationFailed,
    );
    expect(verdict.judgement).toMatchObject({
      error: expect.stringContaining("did not match the contract"),
    });
  });

  test("an over-long quote is clamped rather than failing the whole answer", () => {
    const longQuote = [QUEUE_SOURCE.split("\n")[3], "x".repeat(400)].join("\n");
    const verdict = toCodeReviewVerdict({
      result: completedResult({
        output: buildOutput({ ...GOOD, endLine: 5, quote: longQuote }),
      }),
      ...PROVENANCE,
    });

    if (verdict.kind !== CodeReviewSlotVerdictKind.Judged)
      throw new Error("not judged");
    expect(verdict.judgement.status).toBe(AssessmentEvalRunStatus.Completed);
  });

  test("a dimension left with no verified citation is citation-failed", () => {
    const verdict = toCodeReviewVerdict({
      result: completedResult({ output: buildOutput(INVENTED) }),
      ...PROVENANCE,
    });

    if (verdict.kind !== CodeReviewSlotVerdictKind.Judged)
      throw new Error("not judged");
    expect(verdict.judgement.status).toBe(
      AssessmentEvalRunStatus.CitationFailed,
    );
    expect(verdict.judgement).toMatchObject({
      error: expect.stringContaining(CodeDimension.Readability),
    });
  });

  test("nothing reviewable settles the run as not assessable", () => {
    const verdict = toCodeReviewVerdict({
      result: { outcome: CodeReviewSlotOutcome.NotReviewable, error: null },
      ...PROVENANCE,
    });

    expect(verdict).toEqual({
      kind: CodeReviewSlotVerdictKind.Settled,
      settle: {
        status: AssessmentEvalRunStatus.NotAssessable,
        reason: AssessmentEvalSettleReason.NoReviewableFiles,
      },
    });
  });

  test("a spent model cap settles the run as not assessable", () => {
    const verdict = toCodeReviewVerdict({
      result: { outcome: CodeReviewSlotOutcome.BudgetExhausted, error: "402" },
      ...PROVENANCE,
    });

    expect(verdict).toEqual({
      kind: CodeReviewSlotVerdictKind.Settled,
      settle: {
        status: AssessmentEvalRunStatus.NotAssessable,
        reason: AssessmentEvalSettleReason.CostCapReached,
      },
    });
  });

  test.each([
    [CodeReviewSlotOutcome.TimedOut, "time limit"],
    [CodeReviewSlotOutcome.AgentFailed, "failed before it could answer"],
  ] as const)(
    "%s fails the run with its sentence and the error tail",
    (outcome, sentence) => {
      const verdict = toCodeReviewVerdict({
        result: { outcome, error: "boom" },
        ...PROVENANCE,
      });

      expect(verdict.kind).toBe(CodeReviewSlotVerdictKind.Failed);
      if (verdict.kind !== CodeReviewSlotVerdictKind.Failed) return;
      expect(verdict.error).toContain(sentence);
      expect(verdict.error).toContain("boom");
    },
  );
});

describe("toCodeReviewVerdict with success criteria", () => {
  function judgedCriteria(criteria: unknown[]) {
    const verdict = toCodeReviewVerdict({
      result: completedResult({ output: { ...buildOutput(GOOD), criteria } }),
      ...PROVENANCE,
      successCriteria: CRITERIA,
    });
    if (
      verdict.kind !== CodeReviewSlotVerdictKind.Judged ||
      verdict.judgement.status !== AssessmentEvalRunStatus.Completed
    ) {
      throw new Error("not completed");
    }
    return verdict.judgement.criteria ?? [];
  }

  test("stores one verdict per pinned criterion, in pinned order", () => {
    expect(
      judgedCriteria([
        {
          id: "C3",
          verdict: CriterionVerdict.Missed,
          rationale: "Memory only.",
          citations: [],
        },
        {
          id: "C1",
          verdict: CriterionVerdict.Met,
          rationale: "Throws when full.",
          citations: [GOOD],
        },
        {
          id: "C2",
          verdict: CriterionVerdict.NotApplicable,
          rationale: "No retries asked.",
          citations: [],
        },
      ]),
    ).toEqual([
      {
        id: "C1",
        verdict: CriterionVerdict.Met,
        rationale: "Throws when full.",
        citations: [GOOD],
      },
      {
        id: "C2",
        verdict: CriterionVerdict.NotApplicable,
        rationale: "No retries asked.",
        citations: [],
      },
      {
        id: "C3",
        verdict: CriterionVerdict.Missed,
        rationale: "Memory only.",
        citations: [],
      },
    ]);
  });

  test("a criterion the reviewer skipped is unverified, not missed", () => {
    expect(
      judgedCriteria([
        {
          id: "C1",
          verdict: CriterionVerdict.Met,
          rationale: "Throws when full.",
          citations: [GOOD],
        },
      ]).map((entry) => [entry.id, entry.verdict, entry.rationale]),
    ).toEqual([
      ["C1", CriterionVerdict.Met, "Throws when full."],
      ["C2", CriterionVerdict.Unverified, ""],
      ["C3", CriterionVerdict.Unverified, ""],
    ]);
  });

  test("a met claim with no citation that checks out is unverified and keeps its rationale", () => {
    const [first] = judgedCriteria([
      {
        id: "C1",
        verdict: CriterionVerdict.Met,
        rationale: "Throws when full.",
        citations: [INVENTED],
      },
    ]);
    expect(first).toEqual({
      id: "C1",
      verdict: CriterionVerdict.Unverified,
      rationale: "Throws when full.",
      citations: [],
    });
  });

  test("a malformed criterion is dropped without failing the run", () => {
    expect(
      judgedCriteria([{ id: "C1", verdict: "nailed_it" }]).map(
        (entry) => entry.verdict,
      ),
    ).toEqual([
      CriterionVerdict.Unverified,
      CriterionVerdict.Unverified,
      CriterionVerdict.Unverified,
    ]);
  });

  test("stores no criteria when the attempt pinned none, whatever the answer says", () => {
    const verdict = toCodeReviewVerdict({
      result: completedResult({
        output: {
          ...buildOutput(GOOD),
          criteria: [
            {
              id: "C1",
              verdict: CriterionVerdict.Met,
              rationale: "Yes.",
              citations: [GOOD],
            },
          ],
        },
      }),
      ...PROVENANCE,
    });
    if (
      verdict.kind !== CodeReviewSlotVerdictKind.Judged ||
      verdict.judgement.status !== AssessmentEvalRunStatus.Completed
    ) {
      throw new Error("not completed");
    }
    expect(verdict.judgement.criteria).toBeNull();
  });
});

describe("toCodeReviewVerdict issues", () => {
  test("stores verified issues ordered by severity then confidence, with gapless ids and head lines", () => {
    const judgement = completedWithIssues([
      {
        ...issueOf(
          "Invented.",
          CodeEvalIssueSeverity.High,
          CodeEvalIssueConfidence.Likely,
        ),
        citations: [INVENTED],
      },
      issueOf(
        "Low.",
        CodeEvalIssueSeverity.Low,
        CodeEvalIssueConfidence.Likely,
      ),
      issueOf(
        "High, possible.",
        CodeEvalIssueSeverity.High,
        CodeEvalIssueConfidence.Possible,
      ),
      issueOf(
        "Medium.",
        CodeEvalIssueSeverity.Medium,
        CodeEvalIssueConfidence.Likely,
      ),
      issueOf(
        "High, likely.",
        CodeEvalIssueSeverity.High,
        CodeEvalIssueConfidence.Likely,
      ),
    ]);

    expect(judgement.issues?.map(({ id, title }) => [id, title])).toEqual([
      ["I1", "High, likely."],
      ["I2", "High, possible."],
      ["I3", "Medium."],
      ["I4", "Low."],
    ]);
    expect(judgement.issues?.[0]?.citations).toEqual([
      { ...GOOD, headLines: [QUEUE_SOURCE.split("\n")[3]] },
    ]);
    expect(judgement.promptVersion).toBe(8);
  });

  test("concerns are the top three issue titles, cited without head lines", () => {
    const judgement = completedWithIssues([
      issueOf(
        "Low.",
        CodeEvalIssueSeverity.Low,
        CodeEvalIssueConfidence.Likely,
      ),
      issueOf(
        "Medium.",
        CodeEvalIssueSeverity.Medium,
        CodeEvalIssueConfidence.Likely,
      ),
      issueOf(
        "High.",
        CodeEvalIssueSeverity.High,
        CodeEvalIssueConfidence.Likely,
      ),
      issueOf(
        "Medium, possible.",
        CodeEvalIssueSeverity.Medium,
        CodeEvalIssueConfidence.Possible,
      ),
    ]);

    expect(judgement.concerns).toEqual([
      { text: "High.", citations: [GOOD] },
      { text: "Medium.", citations: [GOOD] },
      { text: "Medium, possible.", citations: [GOOD] },
    ]);
  });

  test("no issues stores an empty list and no concerns", () => {
    const judgement = completedWithIssues([]);

    expect(judgement.issues).toEqual([]);
    expect(judgement.concerns).toEqual([]);
  });
});
