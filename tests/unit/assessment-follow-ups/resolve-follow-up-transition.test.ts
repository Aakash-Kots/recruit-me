import { describe, expect, test } from "vitest";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { resolveFollowUpTransition } from "@/lib/helpers/assessment-follow-ups/resolve-follow-up-transition";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const { Pending, InProgress, Completed, Expired } = AssessmentFollowUpStatus;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveFollowUpTransition", () => {
  test.each([
    [Pending, InProgress],
    [Pending, Expired],
    [InProgress, Completed],
    [InProgress, Expired],
  ])("allows %s → %s", (from, to) => {
    expect(resolveFollowUpTransition({ from, to })).toBe(to);
  });

  test.each([
    [Pending, Completed],
    [Pending, Pending],
    [InProgress, Pending],
    [Completed, Expired],
    [Completed, InProgress],
    [Expired, Pending],
    [Expired, Completed],
  ])("refuses %s → %s", (from, to) => {
    expect(resolveFollowUpTransition({ from, to })).toBeNull();
  });
});
