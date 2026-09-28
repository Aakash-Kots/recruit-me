import { describe, expect, test } from "vitest";
import {
  AiCollaborationDimension,
  CodeQualityDimension,
} from "@/lib/enums/assessment-evals";
import {
  aiCollaborationJudgeOutputSchema,
  codeQualityAgentOutputSchema,
  type CodeQualityJudgeOutput,
  codeQualityJudgeOutputSchema,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const CITATION = {
  path: "src/queue.ts",
  hunkHeader: "@@ -0,0 +1,3 @@",
  quote: "export class Queue {",
};

const VALID: CodeQualityJudgeOutput = {
  level: 3,
  summary: "A sound queue with thin tests.",
  dimensions: [
    { key: CodeQualityDimension.StructureAndDesign, level: 4, rationale: "Clean.", citations: [CITATION] },
    { key: CodeQualityDimension.Readability, level: 3, rationale: "Clear.", citations: [CITATION] },
    { key: CodeQualityDimension.ErrorHandling, level: 3, rationale: "Likely failures.", citations: [CITATION] },
    { key: CodeQualityDimension.Testing, level: 2, rationale: "One test.", citations: [CITATION] },
  ],
  strengths: [],
  concerns: [],
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("codeQualityJudgeOutputSchema", () => {
  test("accepts one judgement per dimension with the overall level in range", () => {
    expect(codeQualityJudgeOutputSchema.safeParse(VALID).success).toBe(true);
  });

  test("rejects a dimension judged twice", () => {
    const [first, second, third] = VALID.dimensions;
    const duplicated = {
      ...VALID,
      dimensions: [first, second, third, { ...second, level: 3 }],
    };
    expect(codeQualityJudgeOutputSchema.safeParse(duplicated).success).toBe(false);
  });

  test("rejects a missing dimension", () => {
    const missing = { ...VALID, dimensions: VALID.dimensions.slice(0, 3) };
    expect(codeQualityJudgeOutputSchema.safeParse(missing).success).toBe(false);
  });

  test("rejects an overall level outside the dimension levels", () => {
    expect(codeQualityJudgeOutputSchema.safeParse({ ...VALID, level: 5 }).success).toBe(false);
    expect(codeQualityJudgeOutputSchema.safeParse({ ...VALID, level: 1 }).success).toBe(false);
  });

  test("rejects a dimension with no citations", () => {
    const uncited = {
      ...VALID,
      dimensions: VALID.dimensions.map((dimension) => ({ ...dimension, citations: [] })),
    };
    expect(codeQualityJudgeOutputSchema.safeParse(uncited).success).toBe(false);
  });
});

describe("aiCollaborationJudgeOutputSchema", () => {
  const judged = Object.values(AiCollaborationDimension).map((key) => ({
    key,
    level: 3,
    rationale: "Some evidence.",
    citations: ["E:evt_1"],
  }));
  const answer = { level: 3, summary: "Steady.", dimensions: judged, strengths: [], concerns: [] };

  test("accepts one evidence-key judgement per dimension", () => {
    expect(aiCollaborationJudgeOutputSchema.safeParse(answer).success).toBe(true);
  });

  test("rejects a missing dimension", () => {
    const missing = { ...answer, dimensions: judged.slice(1) };
    expect(aiCollaborationJudgeOutputSchema.safeParse(missing).success).toBe(false);
  });
});

describe("codeQualityAgentOutputSchema", () => {
  const lineCitation = { path: "src/queue.ts", startLine: 1, endLine: 3, quote: "export class Queue {" };
  const answer = {
    ...VALID,
    dimensions: VALID.dimensions.map((dimension) => ({ ...dimension, citations: [lineCitation] })),
  };

  test("accepts one line-cited judgement per dimension", () => {
    expect(codeQualityAgentOutputSchema.safeParse(answer).success).toBe(true);
  });

  test("leaves an inverted range to the verifier rather than failing the parse", () => {
    const inverted = {
      ...answer,
      strengths: [{ text: "Tidy.", citations: [{ ...lineCitation, startLine: 9, endLine: 2 }] }],
    };
    expect(codeQualityAgentOutputSchema.safeParse(inverted).success).toBe(true);
  });

  test("rejects a missing dimension", () => {
    const missing = { ...answer, dimensions: answer.dimensions.slice(1) };
    expect(codeQualityAgentOutputSchema.safeParse(missing).success).toBe(false);
  });

  test("rejects a hunk citation", () => {
    expect(codeQualityAgentOutputSchema.safeParse(VALID).success).toBe(false);
  });
});
