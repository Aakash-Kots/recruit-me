import { RECORDING_MARKER_KIND_LABELS } from "@/lib/constants/assessment-recordings";
import { RecordingMarkerKind } from "@/lib/enums/assessment-recordings";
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
/** The recording timeline's markers: one per counted commit and per prompt inside the clock window. */
export function buildRecordingMarkers({
  commits,
  prompts,
  clockWindow,
}: BuildRecordingMarkersInput): RecordingMarker[] {
  const windowStartMs = clockWindow.startedAt.getTime();
  const windowEndMs = clockWindow.endedAt.getTime();

  return [
    ...commits.map((commit) => ({
      kind: RecordingMarkerKind.Commit,
      at: commit.committedAt,
      label: `${RECORDING_MARKER_KIND_LABELS[RecordingMarkerKind.Commit]} ${commit.sha.slice(0, SHORT_SHA_LENGTH)} · ${commit.summary}`,
    })),
    ...prompts.map((prompt) => ({
      kind: RecordingMarkerKind.Prompt,
      at: prompt.occurredAt,
      label: `${RECORDING_MARKER_KIND_LABELS[RecordingMarkerKind.Prompt]} · ${clipActivitySnippet(prompt.text)}`,
    })),
  ]
    .filter(
      (marker) =>
        marker.at.getTime() >= windowStartMs &&
        marker.at.getTime() <= windowEndMs,
    )
    .toSorted((left, right) => left.at.getTime() - right.at.getTime());
}
