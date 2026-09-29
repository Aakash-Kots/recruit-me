import type { RecordingObservationWindowList } from "@/lib/types/recording-observations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { loadRecordingObservationPlan } from "@/server/services/recording-observations/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListRecordingObservationWindowsInput = {
  assessmentId: string;
  /** Becomes the watermark every later step reads under. */
  now: Date;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Only bounds cross the step boundary, as JSON; each observe step rebuilds its
// window's clips and context under the returned watermark.
/** The windows a work-session recording's observation covers, with the watermark they were built under. */
export async function listRecordingObservationWindows({
  assessmentId,
  now,
  database = db,
}: ListRecordingObservationWindowsInput): Promise<RecordingObservationWindowList> {
  const plan = await loadRecordingObservationPlan({
    assessmentId,
    recordedBefore: now,
    database,
  });

  return {
    windows: plan.windows.map((window) => ({
      key: window.key,
      ordinal: window.ordinal,
      startedAt: window.startedAt.toISOString(),
      endedAt: window.endedAt.toISOString(),
      decisionPointCount: plan.decisionPoints.filter(
        (point) => point.windowKey === window.key,
      ).length,
    })),
    omittedWindowCount: plan.omittedWindowCount,
    recordedBefore: now.toISOString(),
  };
}
