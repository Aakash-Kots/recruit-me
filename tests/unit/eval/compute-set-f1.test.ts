import { describe, expect, test } from "vitest";
import { computeSetF1 } from "@/lib/helpers/eval/compute-set-f1";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeSetF1", () => {
  test("an exact match scores 1", () => {
    expect(computeSetF1(["go", "rust"], ["go", "rust"])).toBe(1);
  });

  test("no overlap scores 0", () => {
    expect(computeSetF1(["go"], ["rust"])).toBe(0);
  });

  // Filter extraction has no ordering to be right or wrong about: a parse that
  // returns the same two languages the other way round has made no mistake.
  test("ordering does not matter", () => {
    expect(computeSetF1(["rust", "go"], ["go", "rust"])).toBe(1);
  });

  test("duplicates are collapsed rather than counted", () => {
    expect(computeSetF1(["go", "go"], ["go"])).toBe(1);
  });

  test("over-extraction and under-extraction are penalised symmetrically", () => {
    const overExtracted = computeSetF1(["go", "rust"], ["go"]);
    const underExtracted = computeSetF1(["go"], ["go", "rust"]);
    expect(overExtracted).toBeCloseTo(underExtracted, 12);
    expect(overExtracted).toBeCloseTo(2 / 3, 12);
  });

  // Extracting nothing from a query that named nothing is correct, and it is the
  // common case across the semantic and adversarial shapes of the golden set.
  test("two empty sets score 1", () => {
    expect(computeSetF1([], [])).toBe(1);
  });

  test("extracting filters from a query that named none scores 0", () => {
    expect(computeSetF1(["go"], [])).toBe(0);
  });

  test("extracting nothing from a query that named filters scores 0", () => {
    expect(computeSetF1([], ["go"])).toBe(0);
  });
});
