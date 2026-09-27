import { addMilliseconds } from "date-fns";
import { describe, expect, test } from "vitest";
import { ASSESSMENT_DEADLINE_GRACE_MS } from "@/lib/constants/assessments";
import {
  AssessmentCollectionReason,
  AssessmentDeadlineJobDecision,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { resolveDeadlineCollection } from "@/lib/helpers/assessments/resolve-deadline-collection";
import type { ResolveDeadlineCollectionInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DUE_AT = new Date("2026-09-20T12:00:00.000Z");
const GRACE_ENDS_AT = addMilliseconds(DUE_AT, ASSESSMENT_DEADLINE_GRACE_MS);

const DUE_IN_PROGRESS: ResolveDeadlineCollectionInput = {
  status: AssessmentStatus.InProgress,
  format: AssessmentFormat.Timed,
  collectionReason: null,
  rowDueAt: DUE_AT,
  eventDueAt: DUE_AT,
  now: GRACE_ENDS_AT,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveDeadlineCollection", () => {
  test("acts on an in-progress row once the grace has run out", () => {
    expect(resolveDeadlineCollection(DUE_IN_PROGRESS)).toBe(
      AssessmentDeadlineJobDecision.Act,
    );
  });

  test("is not yet due a millisecond before the grace runs out", () => {
    expect(
      resolveDeadlineCollection({
        ...DUE_IN_PROGRESS,
        now: addMilliseconds(GRACE_ENDS_AT, -1),
      }),
    ).toBe(AssessmentDeadlineJobDecision.NotYetDue);
  });

  test("is stale when the row's due date moved", () => {
    expect(
      resolveDeadlineCollection({
        ...DUE_IN_PROGRESS,
        rowDueAt: addMilliseconds(DUE_AT, 60_000),
      }),
    ).toBe(AssessmentDeadlineJobDecision.Stale);
  });

  test("is stale for a take-home", () => {
    expect(
      resolveDeadlineCollection({
        ...DUE_IN_PROGRESS,
        format: AssessmentFormat.TakeHome,
      }),
    ).toBe(AssessmentDeadlineJobDecision.Stale);
  });

  test("is stale when the row has no due date", () => {
    expect(
      resolveDeadlineCollection({ ...DUE_IN_PROGRESS, rowDueAt: null }),
    ).toBe(AssessmentDeadlineJobDecision.Stale);
  });

  test("acts again on a row this job already collected, so its sends land", () => {
    expect(
      resolveDeadlineCollection({
        ...DUE_IN_PROGRESS,
        status: AssessmentStatus.Submitted,
        collectionReason: AssessmentCollectionReason.TimeExpired,
      }),
    ).toBe(AssessmentDeadlineJobDecision.Act);
  });

  test("is settled by the candidate's own submit", () => {
    expect(
      resolveDeadlineCollection({
        ...DUE_IN_PROGRESS,
        status: AssessmentStatus.Submitted,
        collectionReason: AssessmentCollectionReason.Submitted,
      }),
    ).toBe(AssessmentDeadlineJobDecision.AlreadySettled);
  });

  test("is settled by a cancel", () => {
    expect(
      resolveDeadlineCollection({
        ...DUE_IN_PROGRESS,
        status: AssessmentStatus.Cancelled,
      }),
    ).toBe(AssessmentDeadlineJobDecision.AlreadySettled);
  });
});
