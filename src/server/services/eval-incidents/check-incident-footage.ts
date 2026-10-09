import { AssessmentEvalSettleReason } from "@/lib/enums/assessment-evals";
import { AssessmentFormat } from "@/lib/enums/assessments";
import { IncidentRecordingStatus } from "@/lib/enums/eval-incidents";
import type {
  CheckedIncidentFootage,
  IncidentRecordingCheckInput,
} from "@/lib/types/eval-incidents";
import { db, type DbOrTransaction } from "@/server/db/client";
import { checkRecordingObservationFootage } from "@/server/services/capture-annotations/check-recording-observation-footage";
import {
  loadIncidentWindows,
  toStoredIncidentWindows,
} from "@/server/services/eval-incidents/helpers";
import { setIncidentRecording } from "@/server/services/eval-incidents/set-incident-recording";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CheckIncidentFootageInput = Omit<
  IncidentRecordingCheckInput,
  "assessmentId"
> & {
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A take-home is named for what it is rather than read off the stamp, which
// reports it as having no recording like a timed attempt that lost its own.
/** Decide once whether an attempt has footage to watch, marking every incident unavailable when it doesn't. */
export async function checkIncidentFootage({
  runId,
  attempt,
  sessionRecordId,
  database = db,
}: CheckIncidentFootageInput): Promise<CheckedIncidentFootage> {
  const plan = await loadIncidentWindows({
    runId,
    attempt,
    sessionRecordId,
    database,
  });
  const reason =
    plan.record.meta.format === AssessmentFormat.TakeHome
      ? AssessmentEvalSettleReason.TakeHome
      : await checkRecordingObservationFootage({ sessionRecordId, database });
  if (reason === null) return { isObservable: true };

  await setIncidentRecording({
    runId,
    attempt,
    recordings: toStoredIncidentWindows({
      plan,
      keys: plan.incidents.map((incident) => incident.key),
    }).map(({ key, window }) => ({
      key,
      recording: {
        ...window,
        status: IncidentRecordingStatus.Unavailable,
        reason,
      },
    })),
    database,
  });
  return { isObservable: false };
}
