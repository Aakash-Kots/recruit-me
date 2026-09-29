import { renderWindowContext } from "@/lib/helpers/recording-observations/render-window-context";
import type { RecordingObservationWindowContext } from "@/lib/types/recording-observations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { loadRecordingObservationPlan } from "@/server/services/recording-observations/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LoadRecordingObservationWindowInput = {
  assessmentId: string;
  windowKey: string;
  /** The watermark the windows were listed under. */
  recordedBefore: Date;
  /** Most segments per window; production's size unless calibration overrides it. */
  windowSegments?: number;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Null rather than an error when the key no longer resolves, so the observe step
// can skip a window a re-finalized recording dropped instead of failing the run.
/** One listed window's clips, decision points and rendered context, rebuilt under the listing's watermark. */
export async function loadRecordingObservationWindow({
  assessmentId,
  windowKey,
  recordedBefore,
  windowSegments,
  database = db,
}: LoadRecordingObservationWindowInput): Promise<RecordingObservationWindowContext | null> {
  const plan = await loadRecordingObservationPlan({
    assessmentId,
    recordedBefore,
    windowSegments,
    database,
  });
  const window = plan.windows.find((candidate) => candidate.key === windowKey);
  if (window === undefined) return null;

  const decisionPoints = plan.decisionPoints.filter(
    (point) => point.windowKey === window.key,
  );
  return {
    window,
    decisionPoints,
    contextText: renderWindowContext({
      window,
      decisionPoints,
      events: plan.telemetry.events,
      codeEdits: plan.telemetry.codeEdits,
      commits: plan.telemetry.commits,
      brief: plan.telemetry.brief,
    }),
  };
}
