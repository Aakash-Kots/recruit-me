import { describe, expect, test } from "vitest";
import {
  CodeCitationRejection,
  CodeQualityDimension,
  ReviewDiffFileStatus,
} from "@/lib/enums/assessment-evals";
import { verifyCodeCitations } from "@/lib/helpers/assessment-evals/verify-code-citations";
import type { CodeCitation, CodeQualityJudgeOutput } from "@/lib/schemas";
import type { PreparedReviewDiff } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const QUEUE_PATCH = [
  "@@ -1,3 +1,5 @@ export class Queue {",
  "   private items: Job[] = [];",
  "+  private readonly limit: number;",
  "+  constructor(limit: number) { this.limit = limit; }",
  "@@ -40,2 +42,3 @@ export class Queue {",
  "-  push(job: Job) { this.items.push(job); }",
  "+  push(job: Job) {",
  "+    if (this.items.length >= this.limit) throw new QueueFullError();",
].join("\n");

const DIFF: PreparedReviewDiff = {
  reviewedFiles: [
    {
      path: "src/queue.ts",
      previousPath: null,
      status: ReviewDiffFileStatus.Modified,
      patch: QUEUE_PATCH,
      additions: 4,
      deletions: 1,
    },
  ],
  ignoredPaths: ["bun.lock"],
  nameOnlyPaths: ["src/huge.ts"],
  unreviewedPaths: ["src/huge.ts", "src/big.ts"],
  wasTruncated: true,
  reviewedChars: QUEUE_PATCH.length,
};

const GOOD: CodeCitation = {
  path: "src/queue.ts",
  hunkHeader: "@@ -40,2 +42,3 @@",
  quote: "if (this.items.length >= this.limit) throw new QueueFullError();",
};

function buildOutput(citation: CodeCitation): CodeQualityJudgeOutput {
  return {
    level: 3,
    summary: "Solid queue with a limit.",
    dimensions: Object.values(CodeQualityDimension).map((key) => ({
      key,
      level: 3,
      rationale: "Reasonable.",
      citations: [citation],
    })),
    strengths: [{ text: "Enforces its limit.", citations: [citation] }],
    concerns: [],
  };
}

function rejectionOf(citation: CodeCitation): CodeCitationRejection | undefined {
  return verifyCodeCitations({ output: buildOutput(citation), diff: DIFF })
    .rejected[0]?.reason;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("verifyCodeCitations", () => {
  test("passes a quote from the cited hunk", () => {
    const verification = verifyCodeCitations({ output: buildOutput(GOOD), diff: DIFF });
    expect(verification.rejected).toEqual([]);
    expect(verification.uncitedDimensions).toEqual([]);
    expect(verification.output.strengths).toHaveLength(1);
  });

  test("rejects a quote that is real but from another hunk of the same file", () => {
    expect(
      rejectionOf({ ...GOOD, quote: "private readonly limit: number;" }),
    ).toBe(CodeCitationRejection.QuoteNotInHunk);
  });

  test("rejects an invented path", () => {
    expect(rejectionOf({ ...GOOD, path: "src/made-up.ts" })).toBe(
      CodeCitationRejection.UnknownPath,
    );
  });

  test("rejects an ignored or unreviewed path", () => {
    expect(rejectionOf({ ...GOOD, path: "bun.lock" })).toBe(
      CodeCitationRejection.UnreviewedPath,
    );
    expect(rejectionOf({ ...GOOD, path: "src/big.ts" })).toBe(
      CodeCitationRejection.UnreviewedPath,
    );
  });

  test("rejects a header that names no hunk of the file", () => {
    expect(rejectionOf({ ...GOOD, hunkHeader: "@@ -9,2 +9,2 @@" })).toBe(
      CodeCitationRejection.UnknownHunk,
    );
    expect(rejectionOf({ ...GOOD, hunkHeader: "near the push method" })).toBe(
      CodeCitationRejection.UnknownHunk,
    );
  });

  test("matches a header carrying trailing section text", () => {
    expect(
      rejectionOf({ ...GOOD, hunkHeader: "@@ -40,2 +42,3 @@ export class Queue {" }),
    ).toBeUndefined();
  });

  test("matches a quote differing only in diff markers or whitespace", () => {
    expect(
      rejectionOf({
        ...GOOD,
        quote: "+  push(job: Job) {\n+    if (this.items.length   >= this.limit)",
      }),
    ).toBeUndefined();
  });

  test("accepts a quote of removed code", () => {
    expect(
      rejectionOf({ ...GOOD, quote: "push(job: Job) { this.items.push(job); }" }),
    ).toBeUndefined();
  });

  test("rejects a quote that is too short to locate anything", () => {
    expect(rejectionOf({ ...GOOD, quote: "+ limit" })).toBe(
      CodeCitationRejection.QuoteTooShort,
    );
  });

  test("reports a dimension left with no valid citation", () => {
    const output = buildOutput(GOOD);
    const verification = verifyCodeCitations({
      output: {
        ...output,
        dimensions: output.dimensions.map((dimension) =>
          dimension.key === CodeQualityDimension.Testing
            ? { ...dimension, citations: [{ ...GOOD, path: "src/made-up.ts" }] }
            : dimension,
        ),
      },
      diff: DIFF,
    });
    expect(verification.uncitedDimensions).toEqual([CodeQualityDimension.Testing]);
    expect(
      verification.output.dimensions.find(
        (dimension) => dimension.key === CodeQualityDimension.Testing,
      )?.citations,
    ).toEqual([]);
  });

  test("drops a concern left with no valid citation", () => {
    const verification = verifyCodeCitations({
      output: {
        ...buildOutput(GOOD),
        concerns: [
          { text: "Invented.", citations: [{ ...GOOD, path: "README.md" }] },
          { text: "Real.", citations: [GOOD] },
        ],
      },
      diff: DIFF,
    });
    expect(verification.output.concerns.map((concern) => concern.text)).toEqual([
      "Real.",
    ]);
  });
});
