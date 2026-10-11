import { RECORDING_MARKER_KIND_LABELS } from "@/lib/constants/assessment-recordings";
import { EVAL_INCIDENT_KIND_LABELS } from "@/lib/constants/eval-incidents";
import { RecordingMarkerKind } from "@/lib/enums/assessment-recordings";
import { toWorstIncidentOutcome } from "@/lib/helpers/eval-incidents/steering-report";
import { clipActivitySnippet } from "@/lib/helpers/workbench/clip-activity-snippet";
import type {
  BuildRecordingMarkersInput,
  RecordingMarker,
} from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SHORT_SHA_LENGTH = 7;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Commit times come from the candidate's git clock rather than the server's, so
// one outside the window is dropped rather than pinned to an edge it never hit.
/** The recording timeline's markers: one per counted commit, prompt and Steering incident inside the clock window. */
export function buildRecordingMarkers({
  commits,
  prompts,
  incidents,
  clockWindow,
}: BuildRecordingMarkersInput): RecordingMarker[] {
  const windowStartMs = clockWindow.startedAt.getTime();
  const windowEndMs = clockWindow.endedAt.getTime();

  return [
    ...commits.map((commit) => ({
      kind: RecordingMarkerKind.Commit,
      at: commit.committedAt,
      label: `${RECORDING_MARKER_KIND_LABELS[RecordingMarkerKind.Commit]} ${commit.sha.slice(0, SHORT_SHA_LENGTH)} · ${commit.summary}`,
      outcome: null,
    })),
    ...prompts.map((prompt) => ({
      kind: RecordingMarkerKind.Prompt,
      at: prompt.startedAt,
      label: `${RECORDING_MARKER_KIND_LABELS[RecordingMarkerKind.Prompt]} · ${clipActivitySnippet(prompt.text)}`,
      outcome: null,
    })),
    ...incidents.map((incident) => ({
      kind: RecordingMarkerKind.Incident,
      at: incident.startedAt,
      label: `${incident.key} · ${EVAL_INCIDENT_KIND_LABELS[incident.evidence.kind]}`,
      outcome: toWorstIncidentOutcome(incident.outcomes),
    })),
  ]
    .filter(
      (marker) =>
        marker.at.getTime() >= windowStartMs &&
        marker.at.getTime() <= windowEndMs,
    )
    .toSorted((left, right) => left.at.getTime() - right.at.getTime());
}
