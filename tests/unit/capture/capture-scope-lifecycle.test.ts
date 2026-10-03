import { describe, expect, test, vi } from "vitest";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { AssessmentStatus } from "@/lib/enums/assessments";
import { AssessmentInvalidTransitionError } from "@/lib/errors/assessments";
import { closeOpenFollowUp } from "@/server/services/assessment-follow-ups/close-open-follow-up";
import { transitionFollowUp } from "@/server/services/assessment-follow-ups/transition-follow-up";
import { transitionAssessment } from "@/server/services/assessments/transition-assessment";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  toWhereParams,
} from "../_recording-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentMove = {
  from: AssessmentStatus;
  to: AssessmentStatus;
};

type FollowUpMove = {
  from: AssessmentFollowUpStatus;
  to: AssessmentFollowUpStatus;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MILESTONE_AT = new Date("2026-10-02T10:00:00.000Z");

const ENDING_ASSESSMENT_MOVES: readonly AssessmentMove[] = [
  { from: AssessmentStatus.InProgress, to: AssessmentStatus.Submitted },
  { from: AssessmentStatus.Invited, to: AssessmentStatus.Declined },
  { from: AssessmentStatus.Ready, to: AssessmentStatus.Expired },
  { from: AssessmentStatus.InProgress, to: AssessmentStatus.Cancelled },
];

const OPEN_ASSESSMENT_MOVES: readonly AssessmentMove[] = [
  { from: AssessmentStatus.Invited, to: AssessmentStatus.Accepted },
  { from: AssessmentStatus.Ready, to: AssessmentStatus.InProgress },
];

const ENDING_FOLLOW_UP_MOVES: readonly FollowUpMove[] = [
  {
    from: AssessmentFollowUpStatus.InProgress,
    to: AssessmentFollowUpStatus.Completed,
  },
  {
    from: AssessmentFollowUpStatus.Pending,
    to: AssessmentFollowUpStatus.Expired,
  },
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Every guarded update lands on one row, and every unguarded read finds it.
function recordLandedMoves() {
  return createRecordingDatabase((query: RecordedQuery) =>
    query.operation === RecordedOperation.Update ? [{ id: "row_1" }] : [],
  );
}

function scopeEnds(queries: RecordedQuery[]): RecordedQuery[] {
  return queries.filter((query) => query.table === "capture_scope");
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("an assessment's capture scope", () => {
  test.each(ENDING_ASSESSMENT_MOVES)(
    "ends at the move from $from to $to",
    async ({ from, to }) => {
      const { database, queries } = recordLandedMoves();

      await transitionAssessment({
        assessmentId: "asm_1",
        to,
        expectedFrom: from,
        milestoneAt: MILESTONE_AT,
        database,
      });

      const [end] = scopeEnds(queries());
      expect(end?.operation).toBe(RecordedOperation.Update);
      expect(end && toWhereParams(end)).toEqual(["asm_1"]);
    },
  );

  test.each(OPEN_ASSESSMENT_MOVES)(
    "stays open at the move from $from to $to",
    async ({ from, to }) => {
      const { database, queries } = recordLandedMoves();

      await transitionAssessment({
        assessmentId: "asm_1",
        to,
        expectedFrom: from,
        database,
      });

      expect(scopeEnds(queries())).toEqual([]);
    },
  );

  test("a lost move leaves the scope alone", async () => {
    const { database, queries } = createRecordingDatabase((query) =>
      query.operation === RecordedOperation.Select ? [{ id: "asm_1" }] : [],
    );

    await expect(
      transitionAssessment({
        assessmentId: "asm_1",
        to: AssessmentStatus.Submitted,
        expectedFrom: AssessmentStatus.InProgress,
        database,
      }),
    ).rejects.toBeInstanceOf(AssessmentInvalidTransitionError);
    expect(scopeEnds(queries())).toEqual([]);
  });
});

describe("a follow-up's capture scope", () => {
  test.each(ENDING_FOLLOW_UP_MOVES)(
    "ends at the move from $from to $to",
    async ({ from, to }) => {
      const { database, queries } = recordLandedMoves();

      await transitionFollowUp({
        followUpId: "fu_1",
        to,
        expectedFrom: from,
        milestoneAt: MILESTONE_AT,
        database,
      });

      const [end] = scopeEnds(queries());
      expect(end && toWhereParams(end)).toEqual(["fu_1"]);
    },
  );

  test("stays open when the take starts", async () => {
    const { database, queries } = recordLandedMoves();

    await transitionFollowUp({
      followUpId: "fu_1",
      to: AssessmentFollowUpStatus.InProgress,
      expectedFrom: AssessmentFollowUpStatus.Pending,
      database,
    });

    expect(scopeEnds(queries())).toEqual([]);
  });

  test("ends when closing the attempt shuts its open follow-up", async () => {
    const { database, queries } = recordLandedMoves();

    await expect(
      closeOpenFollowUp({ assessmentId: "asm_1", database }),
    ).resolves.toBe(true);

    const [end] = scopeEnds(queries());
    expect(end && toWhereParams(end)).toEqual(["row_1"]);
  });

  test("nothing to close ends nothing", async () => {
    const { database, queries } = createRecordingDatabase(() => []);

    await expect(
      closeOpenFollowUp({ assessmentId: "asm_1", database }),
    ).resolves.toBe(false);
    expect(scopeEnds(queries())).toEqual([]);
  });
});
