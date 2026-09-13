import { describe, expect, test } from "vitest";
import { z } from "zod/v4";
import {
  workbenchPromptScoreBatchSchema,
  workbenchPromptScoreSchema,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const validScore = {
  promptNumber: 1,
  specificity: 4,
  context: 3,
  decomposition: 5,
  verification: 2,
  overall: 4,
  rationale:
    "Names the file and asks for a test; leaves out the failing input.",
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("workbenchPromptScoreSchema", () => {
  test("accepts a full set of scores in range", () => {
    expect(workbenchPromptScoreSchema.safeParse(validScore).success).toBe(true);
  });

  test("rejects a score above the ceiling", () => {
    expect(
      workbenchPromptScoreSchema.safeParse({ ...validScore, overall: 6 })
        .success,
    ).toBe(false);
  });

  test("rejects a score below the floor", () => {
    expect(
      workbenchPromptScoreSchema.safeParse({ ...validScore, context: 0 })
        .success,
    ).toBe(false);
  });

  test("rejects a non-integer score", () => {
    expect(
      workbenchPromptScoreSchema.safeParse({ ...validScore, specificity: 3.5 })
        .success,
    ).toBe(false);
  });

  test("still emits an object schema for strict structured output", () => {
    const jsonSchema = z.toJSONSchema(workbenchPromptScoreSchema, {
      io: "output",
    });

    expect(jsonSchema.type).toBe("object");
    expect(Object.keys(jsonSchema.properties ?? {})).toEqual([
      "promptNumber",
      "specificity",
      "context",
      "decomposition",
      "verification",
      "overall",
      "rationale",
    ]);
  });
});

describe("workbenchPromptScoreBatchSchema", () => {
  test("accepts a batch of numbered scores", () => {
    expect(
      workbenchPromptScoreBatchSchema.safeParse({
        scores: [validScore, { ...validScore, promptNumber: 2 }],
      }).success,
    ).toBe(true);
  });

  test("accepts an empty batch", () => {
    expect(
      workbenchPromptScoreBatchSchema.safeParse({ scores: [] }).success,
    ).toBe(true);
  });

  test("rejects a batch whose element is out of range", () => {
    expect(
      workbenchPromptScoreBatchSchema.safeParse({
        scores: [validScore, { ...validScore, promptNumber: 2, overall: 6 }],
      }).success,
    ).toBe(false);
  });

  test("emits an object wrapping an array for strict structured output", () => {
    const jsonSchema = z.toJSONSchema(workbenchPromptScoreBatchSchema, {
      io: "output",
    });

    expect(jsonSchema.type).toBe("object");
    const scores = jsonSchema.properties?.scores;
    expect(typeof scores === "object" && scores.type).toBe("array");
  });
});
