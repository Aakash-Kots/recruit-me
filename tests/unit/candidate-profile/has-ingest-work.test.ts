import { describe, expect, test } from "vitest";
import { hasIngestWork } from "@/lib/helpers/candidate-profile/has-ingest-work";
import type { IngestSourceSummary } from "@/lib/types/candidate-profile";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_SUMMARY: IngestSourceSummary = {
  hasClaims: false,
  hasRepositories: false,
  hasResumeContent: false,
  hasChunks: false,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("hasIngestWork", () => {
  test("an empty profile is the only case with no work", () => {
    expect(hasIngestWork(EMPTY_SUMMARY)).toBe(false);
  });

  test.each([
    ["hasClaims" as const],
    ["hasRepositories" as const],
    ["hasResumeContent" as const],
    ["hasChunks" as const],
  ])("any single source on its own is work: %s", (field) => {
    expect(hasIngestWork({ ...EMPTY_SUMMARY, [field]: true })).toBe(true);
  });

  // Stored chunks with no live source still mean work: they have to be pruned,
  // or a profile that lost its repositories keeps serving their stale chunks.
  test("chunks alone count, so a shrunk source set is still pruned", () => {
    expect(hasIngestWork({ ...EMPTY_SUMMARY, hasChunks: true })).toBe(true);
  });
});
