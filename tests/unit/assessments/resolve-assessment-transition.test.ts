import { describe, expect, test } from "vitest";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { resolveAssessmentTransition } from "@/lib/helpers/assessments/resolve-assessment-transition";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Every edge the state machine allows, listed once so the illegal cases can be
// derived as "every other pair".
const LEGAL_EDGES: ReadonlyArray<[AssessmentStatus, AssessmentStatus]> = [
  [AssessmentStatus.Invited, AssessmentStatus.Accepted],
  [AssessmentStatus.Invited, AssessmentStatus.Declined],
  [AssessmentStatus.Invited, AssessmentStatus.Cancelled],
  [AssessmentStatus.Accepted, AssessmentStatus.InProgress],
  [AssessmentStatus.Accepted, AssessmentStatus.Ready],
  [AssessmentStatus.Accepted, AssessmentStatus.Expired],
  [AssessmentStatus.Accepted, AssessmentStatus.Cancelled],
  [AssessmentStatus.Ready, AssessmentStatus.InProgress],
  [AssessmentStatus.Ready, AssessmentStatus.Expired],
  [AssessmentStatus.Ready, AssessmentStatus.Cancelled],
  [AssessmentStatus.InProgress, AssessmentStatus.Submitted],
  [AssessmentStatus.InProgress, AssessmentStatus.Expired],
  [AssessmentStatus.InProgress, AssessmentStatus.Cancelled],
  [AssessmentStatus.Submitted, AssessmentStatus.Completed],
  [AssessmentStatus.Submitted, AssessmentStatus.Cancelled],
];

const ALL_STATUSES = Object.values(AssessmentStatus);

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveAssessmentTransition", () => {
  test.each(LEGAL_EDGES)("allows %s → %s", (from, to) => {
    expect(resolveAssessmentTransition({ from, to })).toBe(to);
  });

  test("rejects every pair the machine does not name", () => {
    const legal = new Set(LEGAL_EDGES.map(([from, to]) => `${from}->${to}`));
    for (const from of ALL_STATUSES) {
      for (const to of ALL_STATUSES) {
        if (legal.has(`${from}->${to}`)) continue;
        expect(resolveAssessmentTransition({ from, to })).toBeNull();
      }
    }
  });

  test("rejects expiring an invitation through the lifecycle gate", () => {
    expect(
      resolveAssessmentTransition({
        from: AssessmentStatus.Invited,
        to: AssessmentStatus.Expired,
      }),
    ).toBeNull();
  });

  test("rejects walking a submission back into progress", () => {
    expect(
      resolveAssessmentTransition({
        from: AssessmentStatus.Submitted,
        to: AssessmentStatus.InProgress,
      }),
    ).toBeNull();
  });

  test("rejects skipping Start, or walking a started clock back to ready", () => {
    expect(
      resolveAssessmentTransition({
        from: AssessmentStatus.Ready,
        to: AssessmentStatus.Submitted,
      }),
    ).toBeNull();
    expect(
      resolveAssessmentTransition({
        from: AssessmentStatus.InProgress,
        to: AssessmentStatus.Ready,
      }),
    ).toBeNull();
  });

  test("rejects any move out of a terminal state", () => {
    const terminal = [
      AssessmentStatus.Completed,
      AssessmentStatus.Declined,
      AssessmentStatus.Expired,
      AssessmentStatus.Cancelled,
    ];
    for (const from of terminal) {
      for (const to of ALL_STATUSES) {
        expect(resolveAssessmentTransition({ from, to })).toBeNull();
      }
    }
  });

  test("rejects a status transitioning to itself", () => {
    for (const status of ALL_STATUSES) {
      expect(
        resolveAssessmentTransition({ from: status, to: status }),
      ).toBeNull();
    }
  });
});
