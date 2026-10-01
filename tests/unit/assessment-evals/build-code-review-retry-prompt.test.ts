import { describe, expect, test } from "vitest";
import {
  CodeLineCitationRejection,
  CodeDimension,
} from "@/lib/enums/assessment-evals";
import { buildCodeReviewRetryPrompt } from "@/lib/helpers/assessment-evals/build-code-review-retry-prompt";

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
      schemaIssues: ["Each dimension must be judged exactly once."],
    });
    expect(prompt).toContain(
      "- src/a.ts L3–L9 · those lines were not changed by the candidate",
    );
    expect(prompt).toContain("- src/b.ts L4 · no such file at HEAD");
    expect(prompt).toContain(CodeDimension.Testing);
    expect(prompt).toContain("- Each dimension must be judged exactly once.");
  });
});
