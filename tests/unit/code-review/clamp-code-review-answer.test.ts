import { describe, expect, test } from "vitest";
import { ASSESSMENT_EVAL_QUOTE_MAX_CHARS } from "@/lib/constants/assessment-evals";
import {
  CODE_EVAL_ISSUE_LIMITS,
  CODE_REVIEW_OUTPUT_LIMITS,
} from "@/lib/constants/code-review";
import { CODE_EVAL_PROFILES } from "@/lib/constants/code-eval-profiles";
import {
  CodeEvalIssueCategory,
  CodeEvalIssueConfidence,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import { CodeTaskType } from "@/lib/enums/assessments";
import { clampCodeReviewAnswer } from "@/lib/helpers/code-review/clamp-code-review-answer";
import { SUCCESS_CRITERIA_MAX } from "@/lib/constants/success-criteria";
import { buildCodeEvalAgentOutputSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const CODE_LINE =
  "    const scheduled = assignShifts({ staff, shifts, rules });";

const LONG_QUOTE = Array.from({ length: 12 }, () => CODE_LINE).join("\n");

const LONG_PROSE = "The planner keeps every rule in one pass and ".repeat(40);

const citation = {
  path: "src/plan.ts",
  startLine: 1,
  endLine: 12,
  quote: LONG_QUOTE,
};

const GENERAL_KEYS = CODE_EVAL_PROFILES[CodeTaskType.General].dimensions.map(
  (dimension) => dimension.key,
);

const codeEvalAgentOutputSchema = buildCodeEvalAgentOutputSchema({
  dimensionKeys: GENERAL_KEYS,
});

const OVERLONG_ISSUE = {
  title: LONG_PROSE,
  detail: LONG_PROSE.repeat(2),
  category: CodeEvalIssueCategory.Defect,
  severity: CodeEvalIssueSeverity.High,
  confidence: CodeEvalIssueConfidence.Likely,
  citations: [citation],
};

const OVERLONG_ANSWER = {
  summary: LONG_PROSE,
  dimensions: GENERAL_KEYS.map((key) => ({
    key,
    level: 4,
    rationale: LONG_PROSE,
    citations: [citation],
  })),
  strengths: [{ text: LONG_PROSE, citations: [citation] }],
  issues: [OVERLONG_ISSUE],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("clampCodeReviewAnswer", () => {
  test("an over-long answer parses once clamped", () => {
    expect(codeEvalAgentOutputSchema.safeParse(OVERLONG_ANSWER).success).toBe(
      false,
    );
    expect(
      codeEvalAgentOutputSchema.safeParse(
        clampCodeReviewAnswer(OVERLONG_ANSWER),
      ).success,
    ).toBe(true);
  });

  test("a long quote is cut back to whole lines, so it stays verbatim", () => {
    const clamped = codeEvalAgentOutputSchema.parse(
      clampCodeReviewAnswer(OVERLONG_ANSWER),
    );
    const quote = clamped.dimensions[0]?.citations[0]?.quote ?? "";

    expect(quote.length).toBeLessThanOrEqual(ASSESSMENT_EVAL_QUOTE_MAX_CHARS);
    expect(LONG_QUOTE.startsWith(quote)).toBe(true);
    expect(quote.split("\n").every((line) => line === CODE_LINE)).toBe(true);
  });

  test("a one-line quote over the limit is cut at the limit", () => {
    const oneLine = "x".repeat(ASSESSMENT_EVAL_QUOTE_MAX_CHARS + 50);
    const clamped = codeEvalAgentOutputSchema.parse(
      clampCodeReviewAnswer({
        ...OVERLONG_ANSWER,
        strengths: [
          { text: "Long.", citations: [{ ...citation, quote: oneLine }] },
        ],
      }),
    );

    expect(clamped.strengths[0]?.citations[0]?.quote).toBe(
      oneLine.slice(0, ASSESSMENT_EVAL_QUOTE_MAX_CHARS),
    );
  });

  test("prose is cut at a word and marked with an ellipsis", () => {
    const clamped = codeEvalAgentOutputSchema.parse(
      clampCodeReviewAnswer(OVERLONG_ANSWER),
    );

    expect(clamped.summary.length).toBeLessThanOrEqual(
      CODE_REVIEW_OUTPUT_LIMITS.summaryMaxChars,
    );
    expect(clamped.summary.endsWith("…")).toBe(true);
    expect(LONG_PROSE.startsWith(clamped.summary.slice(0, -1))).toBe(true);
    expect(clamped.summary.at(-2)).not.toBe(" ");
    expect(clamped.dimensions[0]?.rationale.length).toBeLessThanOrEqual(
      CODE_REVIEW_OUTPUT_LIMITS.rationaleMaxChars,
    );
    expect(clamped.strengths[0]?.text.length).toBeLessThanOrEqual(
      CODE_REVIEW_OUTPUT_LIMITS.findingMaxChars,
    );
  });

  test("findings past the limit are dropped, keeping the first", () => {
    const strengths = Array.from(
      { length: CODE_REVIEW_OUTPUT_LIMITS.maxFindings + 2 },
      (_, index) => ({
        text: `Strength ${index + 1}.`,
        citations: [citation],
      }),
    );
    const clamped = codeEvalAgentOutputSchema.parse(
      clampCodeReviewAnswer({ ...OVERLONG_ANSWER, strengths }),
    );

    expect(clamped.strengths.map((strength) => strength.text)).toEqual(
      strengths
        .slice(0, CODE_REVIEW_OUTPUT_LIMITS.maxFindings)
        .map((strength) => strength.text),
    );
  });

  test("text within the limits and non-answers are left alone", () => {
    const answer = { ...OVERLONG_ANSWER, summary: "Short.", strengths: [] };
    expect(clampCodeReviewAnswer(answer)).toMatchObject({
      summary: "Short.",
      strengths: [],
    });
    expect(clampCodeReviewAnswer("not an answer")).toBe("not an answer");
    expect(clampCodeReviewAnswer(null)).toBeNull();
  });

  test("criteria are cut to the most there can be, with rationales and quotes clamped", () => {
    const criterion = {
      id: "C1",
      verdict: "met",
      rationale: LONG_PROSE,
      citations: [citation],
    };
    const clamped = clampCodeReviewAnswer({
      ...OVERLONG_ANSWER,
      criteria: Array.from(
        { length: SUCCESS_CRITERIA_MAX + 2 },
        () => criterion,
      ),
    });
    const criteria = (clamped as { criteria: (typeof criterion)[] }).criteria;
    expect(criteria).toHaveLength(SUCCESS_CRITERIA_MAX);
    expect(criteria[0]?.rationale.length).toBeLessThanOrEqual(
      CODE_REVIEW_OUTPUT_LIMITS.rationaleMaxChars,
    );
    expect(criteria[0]?.citations[0]?.quote.length).toBeLessThanOrEqual(
      ASSESSMENT_EVAL_QUOTE_MAX_CHARS,
    );
  });

  test("an answer without criteria gains none", () => {
    expect(clampCodeReviewAnswer(OVERLONG_ANSWER)).not.toHaveProperty(
      "criteria",
    );
  });

  test("issues past the limit are cut to the first, each clamped", () => {
    const issues = Array.from(
      { length: CODE_EVAL_ISSUE_LIMITS.maxIssues + 2 },
      (_, index) => ({ ...OVERLONG_ISSUE, title: `Issue ${index + 1}.` }),
    );
    const clamped = codeEvalAgentOutputSchema.parse(
      clampCodeReviewAnswer({ ...OVERLONG_ANSWER, issues }),
    );

    expect(clamped.issues.map((issue) => issue.title)).toEqual(
      issues
        .slice(0, CODE_EVAL_ISSUE_LIMITS.maxIssues)
        .map((issue) => issue.title),
    );
  });

  test("an issue's title, detail and quotes are clamped, and its citations cut to the limit", () => {
    const clamped = codeEvalAgentOutputSchema.parse(
      clampCodeReviewAnswer({
        ...OVERLONG_ANSWER,
        issues: [
          {
            ...OVERLONG_ISSUE,
            citations: Array.from(
              { length: CODE_EVAL_ISSUE_LIMITS.maxCitations + 2 },
              (_, index) => ({ ...citation, startLine: index + 1 }),
            ),
          },
        ],
      }),
    );
    const [issue] = clamped.issues;

    expect(issue?.title.length).toBeLessThanOrEqual(
      CODE_EVAL_ISSUE_LIMITS.titleMaxChars,
    );
    expect(issue?.title.endsWith("…")).toBe(true);
    expect(issue?.detail.length).toBeLessThanOrEqual(
      CODE_EVAL_ISSUE_LIMITS.detailMaxChars,
    );
    expect(issue?.citations.map(({ startLine }) => startLine)).toEqual([
      1, 2, 3,
    ]);
    expect(issue?.citations[0]?.quote.length).toBeLessThanOrEqual(
      ASSESSMENT_EVAL_QUOTE_MAX_CHARS,
    );
  });

  test("a non-array issues is left for the schema to reject", () => {
    expect(
      clampCodeReviewAnswer({ ...OVERLONG_ANSWER, issues: "none" }),
    ).toMatchObject({ issues: "none" });
  });
});
