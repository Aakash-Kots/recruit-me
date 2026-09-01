import { describe, expect, test } from "vitest";
import { toCommitQuarterKey } from "@/lib/helpers/chunks/to-commit-quarter-key";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCommitQuarterKey", () => {
  test("each quarter starts on its first month", () => {
    expect(toCommitQuarterKey(new Date("2024-01-01T00:00:00Z"))).toBe("2024-Q1");
    expect(toCommitQuarterKey(new Date("2024-04-01T00:00:00Z"))).toBe("2024-Q2");
    expect(toCommitQuarterKey(new Date("2024-07-01T00:00:00Z"))).toBe("2024-Q3");
    expect(toCommitQuarterKey(new Date("2024-10-01T00:00:00Z"))).toBe("2024-Q4");
  });

  // The boundary decides cluster membership, so an off-by-one here re-summarizes
  // two windows instead of none.
  test("the last instant of a quarter stays in that quarter", () => {
    expect(toCommitQuarterKey(new Date("2024-03-31T23:59:59Z"))).toBe("2024-Q1");
    expect(toCommitQuarterKey(new Date("2023-12-31T23:59:59Z"))).toBe("2023-Q4");
  });

  test("the key is read in UTC, not the host's zone", () => {
    // 19:00 in New York on New Year's Eve is already the next year in UTC.
    expect(toCommitQuarterKey(new Date("2024-01-01T00:30:00Z"))).toBe("2024-Q1");
  });
});
