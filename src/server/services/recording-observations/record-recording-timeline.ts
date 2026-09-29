import { AssessmentRecordingKind } from "@/lib/enums/assessment-recordings";
import { RecordingObservationScope } from "@/lib/enums/recording-observations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { findRecordingCoverageStamp } from "@/server/services/assessment-recordings/helpers";
import { loadStoredRecordingObservations } from "@/server/services/recording-observations/helpers";
import { rollUpRecordingTimeline } from "@/server/services/recording-observations/roll-up-recording-timeline";
import { storeRecordingObservation } from "@/server/services/recording-observations/store-recording-observation";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RecordRecordingTimelineInput = {
  runId: string;
  attempt: number;
  assessmentId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Reads the windows back from their rows, so no observation crosses a step; the
// rollup itself never throws, falling back to a timeline grouped in code.
/** Roll the run attempt's readable windows up into a phase timeline, store it and add its cost. */
export async function recordRecordingTimeline({
  runId,
  attempt,
  assessmentId,
  database = db,
}: RecordRecordingTimelineInput): Promise<void> {
  const [{ windows: observations }, coverage] = await Promise.all([
    loadStoredRecordingObservations({ assessmentId, runId, database }),
    findRecordingCoverageStamp({
      assessmentId,
      kind: AssessmentRecordingKind.WorkSession,
      database,
    }),
  ]);
  const [first] = observations;
  const last = observations.at(-1);
  if (first === undefined || last === undefined) return;

  const result = await rollUpRecordingTimeline({ observations, gaps: coverage?.gaps ?? [] });
  await storeRecordingObservation({
    scope: RecordingObservationScope.Timeline,
    runId,
    attempt,
    assessmentId,
    observation: result.timeline,
    startedAt: new Date(first.startedAt),
    endedAt: new Date(last.endedAt),
    modelId: result.modelId,
    providerSlug: result.providerSlug,
    usage: result.usage,
    database,
  });
}
