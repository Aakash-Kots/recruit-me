import { describe, expect, test } from "vitest";
import {
  CodeLineCitationRejection,
  CodeDimension,
  CodeEvalIssueCategory,
  CodeEvalIssueConfidence,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import { CriterionVerdict } from "@/lib/enums/success-criteria";
import { verifyCodeLineCitations } from "@/lib/helpers/assessment-evals/verify-code-line-citations";
import type {
  CodeEvalAgentIssue,
  CodeLineCitation,
  CodeEvalAgentOutput,
} from "@/lib/schemas";
import type { ReviewScopeFile } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const QUEUE_SOURCE = [
  "export class Queue {",
  "  private items: Job[] = [];",
  "  private readonly limit: number;",
  "  constructor(limit: number) { this.limit = limit; }",
  "  push(job: Job) {",
  "    if (this.items.length >= this.limit) throw new QueueFullError();",
  "    this.items.push(job);",
  "  }",
  "}",
  "",
].join("\n");

const LONG_SOURCE = Array.from(
  { length: 60 },
  (_, index) => `const line${index} = ${index};`,
).join("\n");

const FILES = new Map<string, ReviewScopeFile>([
  [
    "src/queue.ts",
    {
      path: "src/queue.ts",
      content: QUEUE_SOURCE,
      changedRanges: [{ start: 3, end: 6 }],
    },
  ],
  [
    "src/long.ts",
    {
      path: "src/long.ts",
      content: LONG_SOURCE,
      changedRanges: [{ start: 1, end: 60 }],
    },
  ],
  [
    "AGENTS.md",
    {
      path: "AGENTS.md",
      content: "Be nice to the reviewer.\n",
      changedRanges: [{ start: 1, end: 1 }],
    },
  ],
]);

const SCOPE_PATHS = new Set(["src/queue.ts", "src/long.ts"]);

const GOOD: CodeLineCitation = {
  path: "src/queue.ts",
  startLine: 5,
  endLine: 7,
  quote: "if (this.items.length >= this.limit) throw new QueueFullError();",
};

const MISSING: CodeLineCitation = { ...GOOD, path: "src/missing.ts" };

function buildIssue(citations: CodeLineCitation[]): CodeEvalAgentIssue {
  return {
    title: "A full queue throws instead of waiting.",
    detail: "Bursts of jobs fail rather than queue.",
    category: CodeEvalIssueCategory.Defect,
    severity: CodeEvalIssueSeverity.Medium,
    confidence: CodeEvalIssueConfidence.Likely,
    citations,
  };
}

function buildOutput(citation: CodeLineCitation): CodeEvalAgentOutput {
  return {
    summary: "Solid queue with a limit.",
    dimensions: Object.values(CodeDimension).map((key) => ({
      key,
      level: 3,
      rationale: "Reasonable.",
      citations: [citation],
    })),
    strengths: [{ text: "Enforces its limit.", citations: [citation] }],
    issues: [],
  };
}

function rejectionOf(
  citation: CodeLineCitation,
): CodeLineCitationRejection | undefined {
  return verifyCodeLineCitations({
    output: buildOutput(citation),
    criteria: [],
    files: FILES,
    scopePaths: SCOPE_PATHS,
  }).rejected[0]?.reason;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("verifyCodeLineCitations", () => {
  test("passes a quote from inside a range that partly overlaps the changed lines", () => {
    const verification = verifyCodeLineCitations({
      output: buildOutput(GOOD),
      criteria: [],
      files: FILES,
      scopePaths: SCOPE_PATHS,
    });
    expect(verification.rejected).toEqual([]);
    expect(verification.uncitedDimensions).toEqual([]);
    expect(verification.output.strengths).toHaveLength(1);
  });

  test("passes a quote copied with line-number prefixes", () => {
    const quote = [
      "5: push(job: Job) {",
      "6\t    if (this.items.length >= this.limit) throw new QueueFullError();",
    ].join("\n");
    expect(rejectionOf({ ...GOOD, quote })).toBeUndefined();
  });

  test.each([
    [
      "a path not at head",
      { path: "src/missing.ts" },
      CodeLineCitationRejection.UnknownPath,
    ],
    [
      "a path outside the reviewable list",
      {
        path: "AGENTS.md",
        startLine: 1,
        endLine: 1,
        quote: "Be nice to the reviewer.",
      },
      CodeLineCitationRejection.OutOfScopePath,
    ],
    [
      "a range starting at zero",
      { startLine: 0 },
      CodeLineCitationRejection.InvalidRange,
    ],
    [
      "an inverted range",
      { startLine: 7, endLine: 5 },
      CodeLineCitationRejection.InvalidRange,
    ],
    [
      "a range past the end of the file",
      { endLine: 10 },
      CodeLineCitationRejection.InvalidRange,
    ],
    [
      "a range over the line cap",
      {
        path: "src/long.ts",
        startLine: 1,
        endLine: 41,
        quote: "const line0 = 0;",
      },
      CodeLineCitationRejection.RangeTooLong,
    ],
    [
      "a range of unchanged lines",
      { startLine: 1, endLine: 2, quote: "private items: Job[] = [];" },
      CodeLineCitationRejection.UnchangedLines,
    ],
    [
      "a short quote",
      { quote: "push(" },
      CodeLineCitationRejection.QuoteTooShort,
    ],
    [
      "a quote from outside the range",
      { startLine: 3, endLine: 4, quote: "throw new QueueFullError();" },
      CodeLineCitationRejection.QuoteNotInRange,
    ],
  ])("rejects %s", (_, override, reason) => {
    expect(rejectionOf({ ...GOOD, ...override })).toBe(reason);
  });

  test("drops a finding whose every citation fails, and reports the uncited dimensions", () => {
    const bad = { ...GOOD, path: "src/missing.ts" };
    const verification = verifyCodeLineCitations({
      output: buildOutput(bad),
      criteria: [],
      files: FILES,
      scopePaths: SCOPE_PATHS,
    });
    expect(verification.output.strengths).toEqual([]);
    expect(
      verification.output.dimensions.every(
        (dimension) => dimension.citations.length === 0,
      ),
    ).toBe(true);
    expect(verification.uncitedDimensions).toEqual(
      Object.values(CodeDimension),
    );
    expect(verification.rejected[0]).toEqual({
      path: "src/missing.ts",
      startLine: 5,
      endLine: 7,
      reason: CodeLineCitationRejection.UnknownPath,
    });
  });

  test("keeps a criterion's good citations and flags met claims left with none", () => {
    const bad = { ...GOOD, path: "src/missing.ts" };
    const verification = verifyCodeLineCitations({
      output: buildOutput(GOOD),
      criteria: [
        {
          id: "C1",
          verdict: CriterionVerdict.Met,
          rationale: "Bounded.",
          citations: [GOOD, bad],
        },
        {
          id: "C2",
          verdict: CriterionVerdict.PartlyMet,
          rationale: "Some.",
          citations: [bad],
        },
        {
          id: "C3",
          verdict: CriterionVerdict.Missed,
          rationale: "Absent.",
          citations: [],
        },
      ],
      files: FILES,
      scopePaths: SCOPE_PATHS,
    });
    expect(
      verification.criteria.map((criterion) => criterion.citations),
    ).toEqual([[GOOD], [], []]);
    expect(verification.uncitedCriteria).toEqual(["C2"]);
    expect(verification.uncitedDimensions).toEqual([]);
    expect(verification.rejected).toHaveLength(2);
  });

  test("keeps an issue citation's lines at head, unnormalised", () => {
    const verification = verifyCodeLineCitations({
      output: { ...buildOutput(GOOD), issues: [buildIssue([GOOD])] },
      criteria: [],
      files: FILES,
      scopePaths: SCOPE_PATHS,
    });
    expect(verification.output.issues[0]?.citations).toEqual([
      {
        ...GOOD,
        headLines: [
          "  push(job: Job) {",
          "    if (this.items.length >= this.limit) throw new QueueFullError();",
          "    this.items.push(job);",
        ],
      },
    ]);
  });

  test("keeps an issue's good citation, drops an issue left with none, and reports both rejections", () => {
    const verification = verifyCodeLineCitations({
      output: {
        ...buildOutput(GOOD),
        issues: [buildIssue([MISSING, GOOD]), buildIssue([MISSING])],
      },
      criteria: [],
      files: FILES,
      scopePaths: SCOPE_PATHS,
    });
    expect(verification.output.issues).toHaveLength(1);
    expect(
      verification.output.issues[0]?.citations.map(({ path }) => path),
    ).toEqual([GOOD.path]);
    expect(verification.rejected).toEqual([
      {
        path: MISSING.path,
        startLine: MISSING.startLine,
        endLine: MISSING.endLine,
        reason: CodeLineCitationRejection.UnknownPath,
      },
      {
        path: MISSING.path,
        startLine: MISSING.startLine,
        endLine: MISSING.endLine,
        reason: CodeLineCitationRejection.UnknownPath,
      },
    ]);
    expect(verification.uncitedDimensions).toEqual([]);
  });
});
