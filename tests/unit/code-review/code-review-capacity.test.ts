import { describe, expect, test } from "vitest";
import { CODE_REVIEW_MAX_LIVE_SANDBOXES } from "@/lib/constants/code-review";
import {
  hasCodeReviewCapacity,
  listRealReviewSandboxIds,
  toReservedSandboxId,
} from "@/lib/helpers/code-review/code-review-capacity";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("hasCodeReviewCapacity", () => {
  test("room below the cap", () => {
    expect(hasCodeReviewCapacity(CODE_REVIEW_MAX_LIVE_SANDBOXES - 1)).toBe(true);
  });

  test("none at the cap", () => {
    expect(hasCodeReviewCapacity(CODE_REVIEW_MAX_LIVE_SANDBOXES)).toBe(false);
  });
});

describe("listRealReviewSandboxIds", () => {
  test("keeps each real id once, skipping nulls and reservations", () => {
    const ids = listRealReviewSandboxIds([
      "sbx_1",
      null,
      toReservedSandboxId("batch_1"),
      "sbx_1",
      "sbx_2",
    ]);

    expect(ids).toEqual(["sbx_1", "sbx_2"]);
  });
});
