import { and, asc, eq, isNull, lt, max } from "drizzle-orm";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import {
  assessmentRecording,
  assessmentRecordingCoverage,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListExpiredRecordingAssessmentsInput = {
  /** Footage whose latest take began before this instant has expired. */
  cutoff: Date;
  limit: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Retention runs from the last take, so an attempt is kept whole rather than
// losing its early footage while its later footage is still in reach.
/** The ids of assessments whose recording footage is past retention and not yet deleted. */
export async function listExpiredRecordingAssessments({
  cutoff,
  limit,
  database = dbRead,
}: ListExpiredRecordingAssessmentsInput): Promise<string[]> {
  const rows = await database
    .select({ assessmentId: assessmentRecording.assessmentId })
    .from(assessmentRecording)
    .leftJoin(
      assessmentRecordingCoverage,
      and(
        eq(
          assessmentRecordingCoverage.assessmentId,
          assessmentRecording.assessmentId,
        ),
        eq(assessmentRecordingCoverage.kind, AssessmentRecordingKind.WorkSession),
      ),
    )
    .where(isNull(assessmentRecordingCoverage.footageDeletedAt))
    .groupBy(assessmentRecording.assessmentId)
    .having(lt(max(assessmentRecording.startedAt), cutoff))
    .orderBy(asc(assessmentRecording.assessmentId))
    .limit(limit);

  return rows.map((row) => row.assessmentId);
}
