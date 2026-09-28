import type {
  RecordingSeekTarget,
  ResolveRecordingSeekInput,
} from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An instant inside a gap plays from the start of the next segment, since there
// is nothing to show until then; past the last segment there is nothing at all.
/** The segment, from segments sorted by start, that plays at an instant, and the offset into it. */
export function resolveRecordingSeek({
  segments,
  atMs,
}: ResolveRecordingSeekInput): RecordingSeekTarget | null {
  const segmentIndex = segments.findIndex(
    (segment) => segment.endedAt.getTime() > atMs,
  );
  const segment = segments[segmentIndex];
  if (segment === undefined) return null;

  return {
    segmentIndex,
    offsetMs: Math.max(0, atMs - segment.startedAt.getTime()),
  };
}
