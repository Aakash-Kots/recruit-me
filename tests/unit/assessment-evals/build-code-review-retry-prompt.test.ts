import { describe, expect, test } from "vitest";
import {
  CodeLineCitationRejection,
  CodeDimension,
  CodeEvalIssueCategory,
  CodeEvalIssueConfidence,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import { buildCodeReviewRetryPrompt } from "@/lib/helpers/assessment-evals/build-code-review-retry-prompt";
import { verifyCodeLineCitations } from "@/lib/helpers/assessment-evals/verify-code-line-citations";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCodeReviewRetryPrompt", () => {
  test("names each rejection in plain words, the uncited dimensions and the schema issues", () => {
    const prompt = buildCodeReviewRetryPrompt({
      rejected: [
        {
          path: "src/a.ts",
          startLine: 3,
          endLine: 9,
          reason: CodeLineCitationRejection.UnchangedLines,
        },
        {
          path: "src/b.ts",
          startLine: 4,
          endLine: 4,
          reason: CodeLineCitationRejection.UnknownPath,
        },
      ],
      uncitedDimensions: [CodeDimension.Testing],
      uncitedCriteria: [],
      missingCriteria: [],
      schemaIssues: ["Each dimension must be judged exactly once."],
    });
    expect(prompt).toContain(
      "- src/a.ts L3–L9 · those lines were not changed by the candidate",
    );
    expect(prompt).toContain("- src/b.ts L4 · no such file at HEAD");
    expect(prompt).toContain(CodeDimension.Testing);
    expect(prompt).toContain("- Each dimension must be judged exactly once.");
  });

  test("asks for a citation or a missed on uncited criteria, and an answer for missing ones", () => {
    const prompt = buildCodeReviewRetryPrompt({
      rejected: [],
      uncitedDimensions: [],
      uncitedCriteria: ["C1", "C3"],
      missingCriteria: ["C2", "C4"],
      schemaIssues: [],
    });
    expect(prompt).toContain("Cite the code for C1 or mark it missed.");
    expect(prompt).toContain("Cite the code for C3 or mark it missed.");
    expect(prompt).toContain("Answer C2, C4.");
  });

  test("says nothing about criteria when none went wrong", () => {
    const prompt = buildCodeReviewRetryPrompt({
      rejected: [],
      uncitedDimensions: [CodeDimension.Testing],
      uncitedCriteria: [],
      missingCriteria: [],
      schemaIssues: [],
    });
    expect(prompt).not.toContain("Cite the code for");
    expect(prompt).not.toContain("Answer C");
  });

  test("names a rejected issue citation with its hint", () => {
    const good = {
      path: "src/a.ts",
      startLine: 1,
      endLine: 1,
      quote: "export function run() {",
    };
    const { rejected } = verifyCodeLineCitations({
      output: {
        summary: "Fine.",
        dimensions: [
          {
            key: CodeDimension.Readability,
            level: 3,
            rationale: "Clear.",
            citations: [good],
          },
        ],
        strengths: [],
        issues: [
          {
            title: "Swallows errors.",
            detail: "Failures vanish.",
            category: CodeEvalIssueCategory.Defect,
            severity: CodeEvalIssueSeverity.High,
            confidence: CodeEvalIssueConfidence.Likely,
            citations: [
              { ...good, path: "src/gone.ts", startLine: 7, endLine: 7 },
            ],
          },
        ],
      },
      criteria: [],
      files: new Map([
        [
          "src/a.ts",
          {
            path: "src/a.ts",
            content: "export function run() {}\n",
            changedRanges: [{ start: 1, end: 1 }],
          },
        ],
      ]),
      scopePaths: new Set(["src/a.ts"]),
    });
    const prompt = buildCodeReviewRetryPrompt({
      rejected,
      uncitedDimensions: [],
      uncitedCriteria: [],
      missingCriteria: [],
      schemaIssues: [],
    });
    expect(prompt).toContain("- src/gone.ts L7 · no such file at HEAD");
  });
});
