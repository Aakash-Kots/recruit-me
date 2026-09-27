import { addMilliseconds } from "date-fns";
import { and, eq, inArray } from "drizzle-orm";
import { ASSESSMENT_DEADLINE_GRACE_MS } from "@/lib/constants/assessments";
import {
  AssessmentDeadlineJob,
  AssessmentFormat,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { isDeadlinePassed } from "@/lib/helpers/assessments/is-deadline-passed";
import { toAssessmentStatus } from "@/lib/helpers/assessments/to-assessment-status";
import type { StuckTimedAssessment } from "@/lib/types/assessments";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListStuckTimedAssessmentsInput = {
  now: Date;
  /** Narrow the check to one row; omitted, every open timed row is checked. */
  assessmentId?: string;
  database?: DbOrTransaction;
};

type OpenTimedRow = {
  id: string;
  status: string;
  dueAt: Date | null;
  startBy: Date | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Every status a deadline or start-window job still has to move a timed row out of.
const OPEN_TIMED_STATUSES: AssessmentStatus[] = [
  AssessmentStatus.Accepted,
  AssessmentStatus.Ready,
  AssessmentStatus.InProgress,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// An in-progress row keys on its due date; an unstarted one on its start-by.
/** The job that should already have closed this row, or null when none is late. */
function toStuckTimedAssessment(
  row: OpenTimedRow,
  now: Date,
): StuckTimedAssessment | null {
  const isStarted =
    toAssessmentStatus(row.status) === AssessmentStatus.InProgress;
  const instant = isStarted ? row.dueAt : row.startBy;
  if (
    instant === null ||
    !isDeadlinePassed({
      deadline: addMilliseconds(instant, ASSESSMENT_DEADLINE_GRACE_MS),
      now,
    })
  ) {
    return null;
  }
  return isStarted
    ? {
        assessmentId: row.id,
        job: AssessmentDeadlineJob.EnforceDeadline,
        dueAt: instant,
      }
    : {
        assessmentId: row.id,
        job: AssessmentDeadlineJob.ExpireUnstarted,
        startBy: instant,
      };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Open timed rows are few, so the overdue check runs in JS rather than as a
// status-by-column condition in SQL.
/** Timed rows still open past the instant their deadline job should have closed them. */
export async function listStuckTimedAssessments({
  now,
  assessmentId,
  database = db,
}: ListStuckTimedAssessmentsInput): Promise<StuckTimedAssessment[]> {
  const rows = await database
    .select({
      id: assessment.id,
      status: assessment.status,
      dueAt: assessment.dueAt,
      startBy: assessment.startBy,
    })
    .from(assessment)
    .where(
      and(
        eq(assessment.format, AssessmentFormat.Timed),
        inArray(assessment.status, OPEN_TIMED_STATUSES),
        assessmentId === undefined
          ? undefined
          : eq(assessment.id, assessmentId),
      ),
    );

  return rows.flatMap((row) => {
    const stuck = toStuckTimedAssessment(row, now);
    return stuck === null ? [] : [stuck];
  });
}
