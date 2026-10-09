import { IncidentRecordingStatus } from "@/lib/enums/eval-incidents";
import { toIncidentClips } from "@/lib/helpers/eval-incidents/incident-clips";
import type {
  IncidentRecordingCheckInput,
  ListedIncidentClip,
} from "@/lib/types/eval-incidents";
import { db, type DbOrTransaction } from "@/server/db/client";
import { loadObservationSegments } from "@/server/services/capture-annotations/helpers";
import {
  loadIncidentWindows,
  toStoredIncidentWindows,
} from "@/server/services/eval-incidents/helpers";
import { setIncidentRecording } from "@/server/services/eval-incidents/set-incident-recording";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListIncidentClipsInput = IncidentRecordingCheckInput & {
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Returns keys only: each observe step recomputes its clip from the frozen
// record, so no segment or row ever sits in step history.
/** Cut an attempt's incidents into clips, marking the ones too little footage covers as unrecorded. */
export async function listIncidentClips({
  runId,
  attempt,
  sessionRecordId,
  assessmentId,
  database = db,
}: ListIncidentClipsInput): Promise<ListedIncidentClip[]> {
  const [plan, segments] = await Promise.all([
    loadIncidentWindows({ runId, attempt, sessionRecordId, database }),
    loadObservationSegments({ assessmentId, database }),
  ]);
  const { clips, unrecordedKeys } = toIncidentClips({
    windows: plan.windows,
    segments,
    record: plan.record,
  });

  await setIncidentRecording({
    runId,
    attempt,
    recordings: toStoredIncidentWindows({ plan, keys: unrecordedKeys }).map(
      ({ key, window }) => ({
        key,
        recording: { ...window, status: IncidentRecordingStatus.Unrecorded },
      }),
    ),
    database,
  });
  return clips.map((clip) => ({
    clipKey: clip.key,
    incidentKeys: clip.incidentKeys,
  }));
}
