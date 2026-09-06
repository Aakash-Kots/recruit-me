import { describe, expect, test } from "vitest";
import { PullRequestReviewState } from "@/lib/enums/assessments";
import {
  toPullRequestReviewState,
  toStoredPullRequestReviewState,
} from "@/lib/helpers/assessments/to-pull-request-review-state";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toPullRequestReviewState", () => {
  test.each([
    ["approved", PullRequestReviewState.Approved],
    ["APPROVED", PullRequestReviewState.Approved],
    ["changes_requested", PullRequestReviewState.ChangesRequested],
    ["CHANGES_REQUESTED", PullRequestReviewState.ChangesRequested],
    ["commented", PullRequestReviewState.Commented],
    ["DISMISSED", PullRequestReviewState.Dismissed],
  ])("reads %s as %s", (value, expected) => {
    expect(toPullRequestReviewState(value)).toBe(expected);
  });

  test.each([["pending"], ["PENDING"], ["something_new"]])(
    "declines to store %s",
    (value) => {
      expect(toPullRequestReviewState(value)).toBeNull();
    },
  );
});

describe("toStoredPullRequestReviewState", () => {
  test("reads a stored state back", () => {
    expect(toStoredPullRequestReviewState("changes_requested")).toBe(
      PullRequestReviewState.ChangesRequested,
    );
  });

  test("falls back to commented for a value the enum no longer has", () => {
    expect(toStoredPullRequestReviewState("retired")).toBe(
      PullRequestReviewState.Commented,
    );
  });
});
