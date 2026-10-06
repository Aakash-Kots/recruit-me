import type { RecordingObservationClip } from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClipInput = {
  /** One-based, as the context labels it. */
  index: number;
  segmentId: string;
  /** Seconds after the fixture epoch the clip starts. */
  start: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EPOCH_MS = Date.parse("2026-09-28T14:00:00.000Z");

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

/** The instant a number of seconds after the fixture epoch. */
export function at(seconds: number): Date {
  return new Date(EPOCH_MS + seconds * 1_000);
}

/** A one-minute clip of the default take. */
export function clip({
  index,
  segmentId,
  start,
}: ClipInput): RecordingObservationClip {
  return {
    index,
    segmentId,
    storageKey: `recordings/rec_1/${segmentId}.webm`,
    mimeType: "video/webm",
    startedAt: at(start),
    endedAt: at(start + 60),
  };
}
