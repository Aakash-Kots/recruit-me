import { describe, expect, test } from "vitest";
import { CodeQualityDimension } from "@/lib/enums/assessment-evals";
import {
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
