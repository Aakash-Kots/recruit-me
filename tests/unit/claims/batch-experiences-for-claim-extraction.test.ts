import { describe, expect, test } from "vitest";
import { CLAIM_EXTRACTION_EXPERIENCES_PER_BATCH } from "@/lib/constants/claims";
import { batchExperiencesForClaimExtraction } from "@/lib/helpers/claims/batch-experiences-for-claim-extraction";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildIds(count: number): string[] {
  return Array.from({ length: count }, (_, index) => `experience-${index}`);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("batchExperiencesForClaimExtraction", () => {
  test("a resume with no experiences produces no batches", () => {
    expect(batchExperiencesForClaimExtraction([])).toEqual([]);
  });

  test("no batch exceeds what one extraction call carries", () => {
    const batches = batchExperiencesForClaimExtraction(buildIds(11));
    for (const batch of batches) {
      expect(batch.length).toBeLessThanOrEqual(
        CLAIM_EXTRACTION_EXPERIENCES_PER_BATCH,
      );
    }
  });

  test("a trailing partial batch is kept rather than dropped", () => {
    const ids = buildIds(CLAIM_EXTRACTION_EXPERIENCES_PER_BATCH + 1);
    const batches = batchExperiencesForClaimExtraction(ids);
    expect(batches).toHaveLength(2);
    expect(batches.flat()).toEqual(ids);
  });

  // The workflow derives step ids from the first id of each batch, so a
  // reordering would resolve to different steps on replay.
  test("order is preserved, because step ids are derived from it", () => {
    const ids = buildIds(9);
    expect(batchExperiencesForClaimExtraction(ids).flat()).toEqual(ids);
  });

  // Every batch must be non-empty: the workflow keys its step id on the first
  // element, and an empty batch would have no key to use.
  test("no batch is empty", () => {
    for (const count of [1, 4, 5, 12]) {
      for (const batch of batchExperiencesForClaimExtraction(buildIds(count))) {
        expect(batch.length).toBeGreaterThan(0);
      }
    }
  });
});
