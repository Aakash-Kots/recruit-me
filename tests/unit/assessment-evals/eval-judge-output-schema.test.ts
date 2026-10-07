import { describe, expect, test } from "vitest";
import { CODE_EVAL_PROFILES } from "@/lib/constants/code-eval-profiles";
import {
  CodeDimension,
  CodeEvalIssueCategory,
  CodeEvalIssueConfidence,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import { CodeTaskType } from "@/lib/enums/assessments";
import {
  buildCodeEvalAgentOutputSchema,
  type CodeEvalAgentIssue,
  type CodeEvalAgentOutput,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const CITATION = {
  path: "src/queue.ts",
  startLine: 1,
  endLine: 3,
  quote: "export class Queue {",
};

const ISSUE: CodeEvalAgentIssue = {
  title: "A full queue drops the job it was given.",
  detail: "Callers never learn the job was lost.",
  category: CodeEvalIssueCategory.Defect,
  severity: CodeEvalIssueSeverity.High,
  confidence: CodeEvalIssueConfidence.Likely,
  citations: [CITATION],
};

/** The output schema for one task type's profile dimensions. */
function schemaFor(codeTaskType: CodeTaskType) {
  return buildCodeEvalAgentOutputSchema({
    dimensionKeys: CODE_EVAL_PROFILES[codeTaskType].dimensions.map(
      (dimension) => dimension.key,
    ),
  });
}

const codeEvalAgentOutputSchema = schemaFor(CodeTaskType.General);

const VALID: CodeEvalAgentOutput = {
  summary: "A sound queue with thin tests.",
  dimensions: [
    {
      key: CodeDimension.StructureAndDesign,
      level: 4,
      rationale: "Clean.",
      citations: [CITATION],
    },
    {
      key: CodeDimension.Readability,
      level: 3,
      rationale: "Clear.",
      citations: [CITATION],
    },
    {
      key: CodeDimension.ErrorHandling,
      level: 3,
      rationale: "Likely failures.",
      citations: [CITATION],
    },
    {
      key: CodeDimension.Testing,
      level: 2,
      rationale: "One test.",
      citations: [CITATION],
    },
  ],
  strengths: [],
  issues: [],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("codeEvalAgentOutputSchema", () => {
  test("accepts one line-cited judgement per profile dimension", () => {
    expect(codeEvalAgentOutputSchema.safeParse(VALID).success).toBe(true);
  });

  test("rejects a dimension judged twice", () => {
    const [first, second, third] = VALID.dimensions;
    const duplicated = {
      ...VALID,
      dimensions: [first, second, third, { ...second, level: 3 }],
    };
    expect(codeEvalAgentOutputSchema.safeParse(duplicated).success).toBe(false);
  });

  test("rejects a missing dimension", () => {
    const missing = { ...VALID, dimensions: VALID.dimensions.slice(1) };
    expect(codeEvalAgentOutputSchema.safeParse(missing).success).toBe(false);
  });

  test("strips an overall level the model gives, since the level is computed", () => {
    const parsed = codeEvalAgentOutputSchema.safeParse({ ...VALID, level: 5 });
    expect(parsed.success).toBe(true);
    expect(parsed.data).not.toHaveProperty("level");
  });

  test("refuses General's dimensions under the bug-fix profile", () => {
    expect(schemaFor(CodeTaskType.BugFix).safeParse(VALID).success).toBe(false);
  });

  test("accepts an answer on exactly the bug-fix profile's dimensions", () => {
    const bugFix = {
      ...VALID,
      dimensions: CODE_EVAL_PROFILES[CodeTaskType.BugFix].dimensions.map(
        ({ key }) => ({
          key,
          level: 3,
          rationale: "Ok.",
          citations: [CITATION],
        }),
      ),
    };
    expect(schemaFor(CodeTaskType.BugFix).safeParse(bugFix).success).toBe(true);
    expect(codeEvalAgentOutputSchema.safeParse(bugFix).success).toBe(false);
  });

  test("rejects a dimension with no citations", () => {
    const uncited = {
      ...VALID,
      dimensions: VALID.dimensions.map((dimension) => ({
        ...dimension,
        citations: [],
      })),
    };
    expect(codeEvalAgentOutputSchema.safeParse(uncited).success).toBe(false);
  });

  test("leaves an inverted range to the verifier rather than failing the parse", () => {
    const inverted = {
      ...VALID,
      strengths: [
        {
          text: "Tidy.",
          citations: [{ ...CITATION, startLine: 9, endLine: 2 }],
        },
      ],
    };
    expect(codeEvalAgentOutputSchema.safeParse(inverted).success).toBe(true);
  });

  test("rejects a v1 hunk citation", () => {
    const hunkCitation = {
      path: "src/queue.ts",
      hunkHeader: "@@ -0,0 +1,3 @@",
      quote: "export class Queue {",
    };
    const hunkCited = {
      ...VALID,
      dimensions: VALID.dimensions.map((dimension) => ({
        ...dimension,
        citations: [hunkCitation],
      })),
    };
    expect(codeEvalAgentOutputSchema.safeParse(hunkCited).success).toBe(false);
  });

  test("holds code review to its own tight limits", () => {
    const strength = { text: "Bounded.", citations: [CITATION] };
    const fourStrengths = {
      ...VALID,
      strengths: [strength, strength, strength, strength],
    };
    expect(codeEvalAgentOutputSchema.safeParse(fourStrengths).success).toBe(
      false,
    );
    expect(
      codeEvalAgentOutputSchema.safeParse({
        ...VALID,
        summary: "x".repeat(400),
      }).success,
    ).toBe(false);
  });

  test.each([0, 1, 8])("accepts %i issues", (count) => {
    const answer = {
      ...VALID,
      issues: Array.from({ length: count }, () => ISSUE),
    };
    expect(codeEvalAgentOutputSchema.safeParse(answer).success).toBe(true);
  });

  test.each([
    ["a ninth issue", { issues: Array.from({ length: 9 }, () => ISSUE) }],
    [
      "a fourth citation",
      {
        issues: [
          { ...ISSUE, citations: [CITATION, CITATION, CITATION, CITATION] },
        ],
      },
    ],
    ["an uncited issue", { issues: [{ ...ISSUE, citations: [] }] }],
    ["an unknown category", { issues: [{ ...ISSUE, category: "style" }] }],
    [
      "confirmed confidence",
      { issues: [{ ...ISSUE, confidence: "confirmed" }] },
    ],
  ])("rejects %s", (_, override) => {
    expect(
      codeEvalAgentOutputSchema.safeParse({ ...VALID, ...override }).success,
    ).toBe(false);
  });

  test("rejects an answer with concerns and no issues", () => {
    const { issues: _issues, ...withoutIssues } = VALID;
    const concernsOnly = {
      ...withoutIssues,
      concerns: [{ text: "Swallows errors.", citations: [CITATION] }],
    };
    expect(codeEvalAgentOutputSchema.safeParse(concernsOnly).success).toBe(
      false,
    );
  });
});
