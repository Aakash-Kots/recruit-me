import {
  CaptureViewSourceKind,
  CaptureWindowRangeKind,
} from "@/lib/enums/capture-query";
import { RecordingObservationWindowNotFoundError } from "@/lib/errors/capture";
import { getWindow } from "@/lib/helpers/capture-query/get-window";
import { listCaptureWindowBodyHashes } from "@/lib/helpers/capture-query/list-capture-window-body-hashes";
import { buildObservationContext } from "@/lib/helpers/recording-observations/build-observation-context";
import type {
  RecordingObservationTuning,
  WindowObservationResult,
} from "@/lib/types/recording-observations";
import { db, type DbOrTransaction } from "@/server/db/client";
import { loadCaptureBodies } from "@/server/services/capture/load-capture-bodies";
import { loadObservationWindows } from "@/server/services/capture-annotations/helpers";
import { loadCaptureView } from "@/server/services/capture-query/load-capture-view";
import { loadObservationBrief } from "@/server/services/recording-observations/load-observation-brief";
import { observeRecordingWindow } from "@/server/services/recording-observations/observe-recording-window";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ObserveRecordingObservationWindowInput = {
  sessionRecordId: string;
  windowKey: string;
  /** Production's model, frame rate and resolution unless calibration overrides them. */
  tuning?: RecordingObservationTuning;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Each window rebuilds its own cut, context and clips, so a retried step
// re-observes that window alone and its step history holds no capture text.
/** Observe one window of a ready session record's screen recording against the record's capture rows. */
export async function observeRecordingObservationWindow({
  sessionRecordId,
  windowKey,
  tuning,
  database = db,
}: ObserveRecordingObservationWindowInput): Promise<WindowObservationResult> {
  const view = await loadCaptureView({
    kind: CaptureViewSourceKind.Record,
    sessionRecordId,
    annotationRuns: [],
    database,
  });
  const { assessmentId } = view.meta;
  const [windows, brief] = await Promise.all([
    loadObservationWindows({
      assessmentId,
      mediaCoverage: view.rows.mediaCoverage,
      database,
    }),
    loadObservationBrief({ assessmentId, database }),
  ]);
  const window = windows.find(({ key }) => key === windowKey);
  if (window === undefined) throw new RecordingObservationWindowNotFoundError();

  const rows = getWindow({
    view,
    range: {
      kind: CaptureWindowRangeKind.Time,
      from: window.startedAt,
      to: window.endedAt,
    },
    include: { observations: false },
    cursor: null,
  });
  const bodies = await loadCaptureBodies({
    scopeId: view.scopeId,
    sha256s: listCaptureWindowBodyHashes({
      rows,
      include: { patches: false, checkOutput: false },
    }),
    database,
  });

  return observeRecordingWindow({
    assessmentId,
    window,
    ...buildObservationContext({ window, brief, rows, bodies }),
    tuning,
  });
}
