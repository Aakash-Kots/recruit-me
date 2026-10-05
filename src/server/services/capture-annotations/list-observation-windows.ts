import type { RecordingObservationWindow } from "@/lib/types/recording-observations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { loadObservationWindows } from "@/server/services/capture-annotations/helpers";
import { loadSessionRecord } from "@/server/services/session-record/load-session-record";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListObservationWindowsInput = {
  sessionRecordId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** The windows a ready session record's screen recording is observed in, in time order. */
export async function listObservationWindows({
  sessionRecordId,
  database = db,
}: ListObservationWindowsInput): Promise<RecordingObservationWindow[]> {
  const { record } = await loadSessionRecord({ sessionRecordId, database });
  return loadObservationWindows({
    assessmentId: record.meta.assessmentId,
    mediaCoverage: record.mediaCoverage,
    database,
  });
}
