import { describe, expect, test } from "vitest";
import {
  AiCollaborationDimension,
  CodeDimension,
} from "@/lib/enums/assessment-evals";
import {
  aiCollaborationJudgeOutputSchema,
  type CodeEvalAgentOutput,
  codeEvalAgentOutputSchema,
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

const VALID: CodeEvalAgentOutput = {
  level: 3,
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
  concerns: [],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("codeEvalAgentOutputSchema", () => {
  test("accepts one line-cited judgement per dimension with the overall level in range", () => {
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

  test("rejects an overall level outside the dimension levels", () => {
    expect(
      codeEvalAgentOutputSchema.safeParse({ ...VALID, level: 5 }).success,
    ).toBe(false);
    expect(
      codeEvalAgentOutputSchema.safeParse({ ...VALID, level: 1 }).success,
    ).toBe(false);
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
    const concern = { text: "Swallows errors.", citations: [CITATION] };
    const fourConcerns = {
      ...VALID,
      concerns: [concern, concern, concern, concern],
    };
    expect(codeEvalAgentOutputSchema.safeParse(fourConcerns).success).toBe(
      false,
    );
    expect(
      codeEvalAgentOutputSchema.safeParse({
        ...VALID,
        summary: "x".repeat(400),
      }).success,
    ).toBe(false);
  });
});

describe("aiCollaborationJudgeOutputSchema", () => {
  const judged = Object.values(AiCollaborationDimension).map((key) => ({
    key,
    level: 3,
    rationale: "Some evidence.",
    citations: ["E:evt_1"],
  }));
  const answer = {
    level: 3,
    summary: "Steady.",
    dimensions: judged,
    strengths: [],
    concerns: [],
  };

  test("accepts one evidence-key judgement per dimension", () => {
    expect(aiCollaborationJudgeOutputSchema.safeParse(answer).success).toBe(
      true,
    );
  });

  test("rejects a missing dimension", () => {
    const missing = { ...answer, dimensions: judged.slice(1) };
    expect(aiCollaborationJudgeOutputSchema.safeParse(missing).success).toBe(
      false,
    );
  });

  test("keeps the shared limits code review tightened for itself", () => {
    const concern = { text: "Accepted edits unread.", citations: ["E:evt_1"] };
    const roomy = {
      ...answer,
      summary: "x".repeat(800),
      concerns: Array.from({ length: 6 }, () => concern),
    };
    expect(aiCollaborationJudgeOutputSchema.safeParse(roomy).success).toBe(
      true,
    );
  });
});
