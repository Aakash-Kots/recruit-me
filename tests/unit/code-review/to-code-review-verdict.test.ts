import { describe, expect, test } from "vitest";
import { CODE_EVAL_PROMPT_VERSION } from "@/lib/constants/assessment-evals";
import {
  AssessmentEvalRunStatus,
  AssessmentEvalSettleReason,
  CodeDimension,
} from "@/lib/enums/assessment-evals";
import {
  CodeReviewSlotOutcome,
  CodeReviewSlotVerdictKind,
} from "@/lib/enums/code-review";
import { toCodeReviewVerdict } from "@/lib/helpers/code-review/to-code-review-verdict";
import type {
  CodeLineCitation,
  CodeEvalAgentOutput,
  CodeReviewCitedFiles,
  CodeReviewSlotReport,
} from "@/lib/schemas";
import type { CodeReviewSlotResult } from "@/lib/types/code-review";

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

const PROVENANCE = { modelId: "served-model", providerSlug: "served-provider" };

function buildOutput(citation: CodeLineCitation): CodeEvalAgentOutput {
  return {
    level: 4,
    summary: "A bounded queue.",
    dimensions: Object.values(CodeDimension).map((key) => ({
      key,
      level: 4,
      rationale: "Clear.",
      citations: [citation],
    })),
    strengths: [{ text: "Enforces its limit.", citations: [citation] }],
    concerns: [],
  };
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

  test.each([
    [CodeReviewSlotOutcome.TimedOut, "time limit"],
    [CodeReviewSlotOutcome.BudgetExhausted, "model budget"],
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
