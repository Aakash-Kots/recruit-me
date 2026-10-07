import { describe, expect, test } from "vitest";
import {
  CodeEvalIssueCategory,
  CodeEvalIssueConfidence,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import { orderCodeEvalIssues } from "@/lib/helpers/code-review/order-code-eval-issues";
import type { VerifiedCodeEvalIssue } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A verified issue with the given title, severity and confidence. */
function issueOf(
  title: string,
  severity: CodeEvalIssueSeverity,
  confidence: CodeEvalIssueConfidence,
): VerifiedCodeEvalIssue {
  return {
    title,
    detail: "Why it matters.",
    category: CodeEvalIssueCategory.Defect,
    severity,
    confidence,
    citations: [
      {
        path: "src/a.ts",
        startLine: 1,
        endLine: 1,
        quote: "export function run() {",
        headLines: ["export function run() {"],
      },
    ],
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("orderCodeEvalIssues", () => {
  test("sorts by severity, then confidence, then the reviewer's order", () => {
    const ordered = orderCodeEvalIssues([
      issueOf("low", CodeEvalIssueSeverity.Low, CodeEvalIssueConfidence.Likely),
      issueOf(
        "high possible",
        CodeEvalIssueSeverity.High,
        CodeEvalIssueConfidence.Possible,
      ),
      issueOf(
        "medium first",
        CodeEvalIssueSeverity.Medium,
        CodeEvalIssueConfidence.Likely,
      ),
      issueOf(
        "high likely",
        CodeEvalIssueSeverity.High,
        CodeEvalIssueConfidence.Likely,
      ),
      issueOf(
        "medium second",
        CodeEvalIssueSeverity.Medium,
        CodeEvalIssueConfidence.Likely,
      ),
    ]);

    expect(ordered.map((issue) => issue.title)).toEqual([
      "high likely",
      "high possible",
      "medium first",
      "medium second",
      "low",
    ]);
  });

  test("numbers the stored order I1…In with no gaps", () => {
    const ordered = orderCodeEvalIssues([
      issueOf("b", CodeEvalIssueSeverity.Low, CodeEvalIssueConfidence.Likely),
      issueOf("a", CodeEvalIssueSeverity.High, CodeEvalIssueConfidence.Likely),
    ]);

    expect(ordered.map(({ id, title }) => [id, title])).toEqual([
      ["I1", "a"],
      ["I2", "b"],
    ]);
  });

  test("keeps every other field and leaves the input untouched", () => {
    const input = [
      issueOf("b", CodeEvalIssueSeverity.Low, CodeEvalIssueConfidence.Likely),
      issueOf("a", CodeEvalIssueSeverity.High, CodeEvalIssueConfidence.Likely),
    ];

    const ordered = orderCodeEvalIssues(input);

    expect(ordered[0]).toEqual({ id: "I1", ...input[1] });
    expect(input.map((issue) => issue.title)).toEqual(["b", "a"]);
  });

  test("returns an empty list for no issues", () => {
    expect(orderCodeEvalIssues([])).toEqual([]);
  });
});
