import { describe, expect, test } from "vitest";
import {
  CodeDimension,
  CodeEvalIssueCategory,
  CodeEvalIssueConfidence,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import { CriterionVerdict } from "@/lib/enums/success-criteria";
import { listCitedCodePaths } from "@/lib/helpers/code-review/list-cited-code-paths";
import type { CodeEvalAgentOutput, CodeLineCitation } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function citationAt(path: string): CodeLineCitation {
  return { path, startLine: 1, endLine: 1, quote: "export function run() {" };
}

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const OUTPUT: CodeEvalAgentOutput = {
  summary: "Solid.",
  dimensions: [
    {
      key: CodeDimension.Readability,
      level: 3,
      rationale: "Fine.",
      citations: [citationAt("src/b.ts")],
    },
  ],
  strengths: [{ text: "Clear.", citations: [citationAt("src/a.ts")] }],
  issues: [],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listCitedCodePaths", () => {
  test("lists every distinct path once, sorted", () => {
    expect(listCitedCodePaths(OUTPUT, [])).toEqual(["src/a.ts", "src/b.ts"]);
  });

  test("includes the paths criteria cite", () => {
    expect(
      listCitedCodePaths(OUTPUT, [
        {
          id: "C1",
          verdict: CriterionVerdict.Met,
          rationale: "Done.",
          citations: [citationAt("src/c.ts")],
        },
      ]),
    ).toEqual(["src/a.ts", "src/b.ts", "src/c.ts"]);
  });

  test("includes a path only an issue cites", () => {
    const withIssue: CodeEvalAgentOutput = {
      ...OUTPUT,
      issues: [
        {
          title: "Untested.",
          detail: "The new branch has no test.",
          category: CodeEvalIssueCategory.TestGap,
          severity: CodeEvalIssueSeverity.Low,
          confidence: CodeEvalIssueConfidence.Likely,
          citations: [citationAt("src/d.ts")],
        },
      ],
    };
    expect(listCitedCodePaths(withIssue, [])).toEqual([
      "src/a.ts",
      "src/b.ts",
      "src/d.ts",
    ]);
  });
});
