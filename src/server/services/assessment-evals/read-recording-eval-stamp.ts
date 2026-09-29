import { RECORDING_OBSERVATION_MIN_COVERAGE } from "@/lib/constants/recording-observations";
import { AssessmentEvalSettleReason } from "@/lib/enums/assessment-evals";
import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import type { RecordingEvalStamp } from "@/lib/types/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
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

/** Whether the work-session recording is finalized, and why its footage can't be judged if it can't. */
export async function readRecordingEvalStamp({
  assessmentId,
  database = db,
}: ReadRecordingEvalStampInput): Promise<RecordingEvalStamp> {
  const stamp = await findRecordingCoverageStamp({
    assessmentId,
    kind: AssessmentRecordingKind.WorkSession,
    database,
  });
  if (stamp === null) return { isStamped: false, settleReason: null };
  if (stamp.footageDeletedAt !== null) {
    return { isStamped: true, settleReason: AssessmentEvalSettleReason.FootageDeleted };
  }
  if (stamp.coverageRatio < RECORDING_OBSERVATION_MIN_COVERAGE) {
    return { isStamped: true, settleReason: AssessmentEvalSettleReason.LowRecordingCoverage };
  }
  return { isStamped: true, settleReason: null };
}
