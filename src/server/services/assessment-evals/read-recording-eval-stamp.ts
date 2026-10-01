import { eq } from "drizzle-orm";
import { RECORDING_OBSERVATION_MIN_COVERAGE } from "@/lib/constants/recording-observations";
import { AssessmentEvalSettleReason } from "@/lib/enums/assessment-evals";
import {
  AssessmentRecordingConsentVersion,
  AssessmentRecordingKind,
} from "@/lib/enums/assessment-recordings";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import type { RecordingEvalStamp } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { assessment } from "@/server/db/schema";
import { findRecordingCoverageStamp } from "@/server/services/assessment-recordings/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ReadRecordingEvalStampInput = {
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// An attempt that was never recorded, or whose consent predates analysis, settles
// here at once, so nothing waits on a finalize that will never come.
/** Whether the work-session recording is finalized, and why its footage can't be judged if it can't. */
export async function readRecordingEvalStamp({
  assessmentId,
  database = db,
}: ReadRecordingEvalStampInput): Promise<RecordingEvalStamp> {
  const [row] = await database
    .select({
      screenRecordingRequired: assessment.screenRecordingRequired,
      recordingConsentVersion: assessment.recordingConsentVersion,
    })
    .from(assessment)
    .where(eq(assessment.id, assessmentId))
    .limit(1);
  if (row === undefined) throw new AssessmentNotFoundError();
  if (!row.screenRecordingRequired) {
    return {
      isStamped: true,
      settleReason: AssessmentEvalSettleReason.NoRecording,
    };
  }
  // V1 consent never told the candidate an AI model would analyse the footage.
  if (
    row.recordingConsentVersion === null ||
    row.recordingConsentVersion < AssessmentRecordingConsentVersion.V2
  ) {
    return {
      isStamped: true,
      settleReason: AssessmentEvalSettleReason.RecordingConsentPredatesAnalysis,
    };
  }

  const stamp = await findRecordingCoverageStamp({
    assessmentId,
    kind: AssessmentRecordingKind.WorkSession,
    database,
  });
  if (stamp === null) return { isStamped: false, settleReason: null };
  if (stamp.footageDeletedAt !== null) {
    return {
      isStamped: true,
      settleReason: AssessmentEvalSettleReason.FootageDeleted,
    };
  }
  if (stamp.coverageRatio < RECORDING_OBSERVATION_MIN_COVERAGE) {
    return {
      isStamped: true,
      settleReason: AssessmentEvalSettleReason.LowRecordingCoverage,
    };
  }
  return { isStamped: true, settleReason: null };
}
