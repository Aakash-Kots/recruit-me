import { describe, expect, test } from "vitest";
import {
  ASSESSMENT_EVAL_FINDING_MAX_CHARS,
  ASSESSMENT_EVAL_QUOTE_MAX_CHARS,
  ASSESSMENT_EVAL_SUMMARY_MAX_CHARS,
} from "@/lib/constants/assessment-evals";
import { CodeQualityDimension } from "@/lib/enums/assessment-evals";
import { clampCodeReviewAnswer } from "@/lib/helpers/code-review/clamp-code-review-answer";
import { codeQualityAgentOutputSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const CODE_LINE = "    const scheduled = assignShifts({ staff, shifts, rules });";

const LONG_QUOTE = Array.from({ length: 12 }, () => CODE_LINE).join("\n");

const LONG_PROSE = "The planner keeps every rule in one pass and ".repeat(40);

const citation = { path: "src/plan.ts", startLine: 1, endLine: 12, quote: LONG_QUOTE };

const OVERLONG_ANSWER = {
  level: 4,
  summary: LONG_PROSE,
  dimensions: Object.values(CodeQualityDimension).map((key) => ({
    key,
    level: 4,
    rationale: LONG_PROSE,
    citations: [citation],
  })),
  strengths: [{ text: LONG_PROSE, citations: [citation] }],
  concerns: [{ text: LONG_PROSE, citations: [citation] }],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("clampCodeReviewAnswer", () => {
  test("an over-long answer parses once clamped", () => {
    expect(codeQualityAgentOutputSchema.safeParse(OVERLONG_ANSWER).success).toBe(false);
    expect(
      codeQualityAgentOutputSchema.safeParse(clampCodeReviewAnswer(OVERLONG_ANSWER)).success,
    ).toBe(true);
  });

  test("a long quote is cut back to whole lines, so it stays verbatim", () => {
    const clamped = codeQualityAgentOutputSchema.parse(clampCodeReviewAnswer(OVERLONG_ANSWER));
    const quote = clamped.dimensions[0]?.citations[0]?.quote ?? "";

    expect(quote.length).toBeLessThanOrEqual(ASSESSMENT_EVAL_QUOTE_MAX_CHARS);
    expect(LONG_QUOTE.startsWith(quote)).toBe(true);
    expect(quote.split("\n").every((line) => line === CODE_LINE)).toBe(true);
  });

  test("a one-line quote over the limit is cut at the limit", () => {
    const oneLine = "x".repeat(ASSESSMENT_EVAL_QUOTE_MAX_CHARS + 50);
    const clamped = codeQualityAgentOutputSchema.parse(
      clampCodeReviewAnswer({
        ...OVERLONG_ANSWER,
        concerns: [{ text: "Long.", citations: [{ ...citation, quote: oneLine }] }],
      }),
    );

    expect(clamped.concerns[0]?.citations[0]?.quote).toBe(
      oneLine.slice(0, ASSESSMENT_EVAL_QUOTE_MAX_CHARS),
    );
  });

  test("prose is cut at a word and marked with an ellipsis", () => {
    const clamped = codeQualityAgentOutputSchema.parse(clampCodeReviewAnswer(OVERLONG_ANSWER));

    expect(clamped.summary.length).toBeLessThanOrEqual(ASSESSMENT_EVAL_SUMMARY_MAX_CHARS);
    expect(clamped.summary.endsWith("…")).toBe(true);
    expect(LONG_PROSE.startsWith(clamped.summary.slice(0, -1))).toBe(true);
    expect(clamped.summary.at(-2)).not.toBe(" ");
    expect(clamped.strengths[0]?.text.length).toBeLessThanOrEqual(
      ASSESSMENT_EVAL_FINDING_MAX_CHARS,
    );
  });

  test("text within the limits and non-answers are left alone", () => {
    const answer = { ...OVERLONG_ANSWER, summary: "Short.", strengths: [] };
    expect(clampCodeReviewAnswer(answer)).toMatchObject({ summary: "Short.", strengths: [] });
    expect(clampCodeReviewAnswer("not an answer")).toBe("not an answer");
    expect(clampCodeReviewAnswer(null)).toBeNull();
  });
});
