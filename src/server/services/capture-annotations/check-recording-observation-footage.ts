import { AssessmentEvalSettleReason } from "@/lib/enums/assessment-evals";
import { db, type DbOrTransaction } from "@/server/db/client";
import { readRecordingEvalStamp } from "@/server/services/assessment-evals/read-recording-eval-stamp";
import { loadSessionRecord } from "@/server/services/session-record/load-session-record";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CheckRecordingObservationFootageInput = {
  sessionRecordId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The record's frozen stamp decides, so every reader agrees on what was
// watchable; only retention can take footage away after the freeze.
/** Why a session record's screen recording can't be observed, or null when it can. */
export async function checkRecordingObservationFootage({
  sessionRecordId,
  database = db,
}: CheckRecordingObservationFootageInput): Promise<AssessmentEvalSettleReason | null> {
  const { record } = await loadSessionRecord({ sessionRecordId, database });
  const { stamp } = record.recording;
  if (!stamp.isStamped) return AssessmentEvalSettleReason.RecordingNotFinalized;
  if (stamp.settleReason !== null) return stamp.settleReason;

  const live = await readRecordingEvalStamp({
    assessmentId: record.meta.assessmentId,
    database,
  });
  return live.settleReason === AssessmentEvalSettleReason.FootageDeleted
    ? AssessmentEvalSettleReason.FootageDeleted
    : null;
}
