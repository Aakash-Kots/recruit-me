import { describe, expect, test } from "vitest";
import {
  SUCCESS_CRITERION_LINT_MESSAGES,
  SUCCESS_CRITERION_TEXT_MAX_CHARS,
} from "@/lib/constants/success-criteria";
import {
  SuccessCriterionLintKind,
  SuccessCriterionPriority,
} from "@/lib/enums/success-criteria";
import { resolveSuccessCriteriaSuggestions } from "@/lib/helpers/assessments/resolve-success-criteria-suggestions";
import type {
  RoleAssessmentSuccessCriterion,
  SuccessCriteriaSuggestionOutput,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CRITERIA: RoleAssessmentSuccessCriterion[] = [
  {
    text: "Charges are idempotent per request id.",
    priority: SuccessCriterionPriority.Must,
  },
  { text: "Code is clean", priority: SuccessCriterionPriority.Should },
];

const NO_OUTPUT: SuccessCriteriaSuggestionOutput = {
  suggestions: [],
  flags: [],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function must(text: string): RoleAssessmentSuccessCriterion {
  return { text, priority: SuccessCriterionPriority.Must };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveSuccessCriteriaSuggestions", () => {
  test("drops over-long, blank and locally flagged suggestions", () => {
    const result = resolveSuccessCriteriaSuggestions({
      output: {
        ...NO_OUTPUT,
        suggestions: [
          must("x".repeat(SUCCESS_CRITERION_TEXT_MAX_CHARS + 1)),
          must("   "),
          must("The code is readable throughout"),
          must("Refunds reverse the original charge"),
        ],
      },
      criteria: CRITERIA,
      count: 6,
    });

    expect(result.suggestions).toEqual([
      must("Refunds reverse the original charge"),
    ]);
  });

  test("dedupes against existing criteria and against itself", () => {
    const result = resolveSuccessCriteriaSuggestions({
      output: {
        ...NO_OUTPUT,
        suggestions: [
          must("charges are  idempotent per request id"),
          must("Refunds reverse the original charge."),
          must("refunds reverse the original charge"),
        ],
      },
      criteria: CRITERIA,
      count: 6,
    });

    expect(result.suggestions).toEqual([
      must("Refunds reverse the original charge."),
    ]);
  });

  test("slices to count", () => {
    const result = resolveSuccessCriteriaSuggestions({
      output: {
        ...NO_OUTPUT,
        suggestions: [
          must("Refunds reverse the original charge"),
          must("Webhooks retry with exponential backoff"),
          must("Invoices list the tax line separately"),
        ],
      },
      criteria: CRITERIA,
      count: 2,
    });

    expect(result.suggestions).toHaveLength(2);
  });

  test("maps 1-based flags to 0-based indexes and drops out-of-range ones", () => {
    const result = resolveSuccessCriteriaSuggestions({
      output: {
        ...NO_OUTPUT,
        flags: [
          {
            criterion: 2,
            kind: SuccessCriterionLintKind.QualityStatement,
            message: "Says nothing about behaviour.",
            rewrite: null,
          },
          {
            criterion: 0,
            kind: SuccessCriterionLintKind.Vague,
            message: "Out of range.",
            rewrite: null,
          },
          {
            criterion: 3,
            kind: SuccessCriterionLintKind.Vague,
            message: "Out of range.",
            rewrite: null,
          },
        ],
      },
      criteria: CRITERIA,
      count: 0,
    });

    expect(result.flags).toEqual([
      {
        index: 1,
        kind: SuccessCriterionLintKind.QualityStatement,
        message: "Says nothing about behaviour.",
        rewrite: null,
      },
    ]);
  });

  test("keeps the first flag per criterion", () => {
    const result = resolveSuccessCriteriaSuggestions({
      output: {
        ...NO_OUTPUT,
        flags: [
          {
            criterion: 1,
            kind: SuccessCriterionLintKind.NotInBrief,
            message: "First.",
            rewrite: null,
          },
          {
            criterion: 1,
            kind: SuccessCriterionLintKind.Vague,
            message: "Second.",
            rewrite: null,
          },
        ],
      },
      criteria: CRITERIA,
      count: 0,
    });

    expect(result.flags.map((flag) => flag.message)).toEqual(["First."]);
  });

  test("drops a bad rewrite but keeps its flag", () => {
    const result = resolveSuccessCriteriaSuggestions({
      output: {
        ...NO_OUTPUT,
        flags: [
          {
            criterion: 2,
            kind: SuccessCriterionLintKind.QualityStatement,
            message: "About quality.",
            rewrite: "The code is clean and readable",
          },
          {
            criterion: 1,
            kind: SuccessCriterionLintKind.NotInBrief,
            message: "Not asked for.",
            rewrite: "y".repeat(SUCCESS_CRITERION_TEXT_MAX_CHARS + 1),
          },
        ],
      },
      criteria: CRITERIA,
      count: 0,
    });

    expect(result.flags.map((flag) => flag.rewrite)).toEqual([null, null]);
  });

  test("keeps a good rewrite, trimmed", () => {
    const result = resolveSuccessCriteriaSuggestions({
      output: {
        ...NO_OUTPUT,
        flags: [
          {
            criterion: 2,
            kind: SuccessCriterionLintKind.QualityStatement,
            message: "About quality.",
            rewrite: "  Refunds reverse the original charge ",
          },
        ],
      },
      criteria: CRITERIA,
      count: 0,
    });

    expect(result.flags[0]?.rewrite).toBe(
      "Refunds reverse the original charge",
    );
  });

  test("fills a blank message from the constant", () => {
    const result = resolveSuccessCriteriaSuggestions({
      output: {
        ...NO_OUTPUT,
        flags: [
          {
            criterion: 1,
            kind: SuccessCriterionLintKind.NotCheckableFromCode,
            message: "  ",
            rewrite: null,
          },
        ],
      },
      criteria: CRITERIA,
      count: 0,
    });

    expect(result.flags[0]?.message).toBe(
      SUCCESS_CRITERION_LINT_MESSAGES[
        SuccessCriterionLintKind.NotCheckableFromCode
      ],
    );
  });
});
