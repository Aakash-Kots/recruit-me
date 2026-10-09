import type {
  RecordingObservationClip,
  ToWallClockMsInput,
} from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToClipTimeLabelInput = {
  clips: readonly RecordingObservationClip[];
  at: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Fractional seconds are tolerated and truncated: the clips play at 1 fps, and
// dropping a whole answer over a stray `.5` would lose more than the rounding does.
const CLIP_OFFSET_PATTERN = /^(\d{1,3}):([0-5]\d)(?:\.\d+)?$/;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Floored, not rounded like a countdown, so an instant never labels a second the
// clip hasn't reached. An instant in the seam between two clips opens the next one,
// and one past the last clip clamps to its end.
/** Where a wall-clock instant sits in a window's clips, labelled `Clip n @ mm:ss`. */
export function toClipTimeLabel({ clips, at }: ToClipTimeLabelInput): string {
  const atMs = at.getTime();
  const clip =
    clips.find((candidate) => atMs < candidate.endedAt.getTime()) ?? clips.at(-1);
  if (clip === undefined) return "Clip 1 @ 00:00";

  const offsetMs = Math.min(
    Math.max(0, atMs - clip.startedAt.getTime()),
    clip.endedAt.getTime() - clip.startedAt.getTime(),
  );
  const totalSeconds = Math.floor(offsetMs / 1_000);
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `Clip ${clip.index} @ ${minutes}:${seconds}`;
}

// An offset past the clip's end clamps to it rather than spilling into the next
// clip, which the model never said it was looking at.
/** A `Clip n @ mm:ss` citation on the wall clock, or null for an unknown clip or a malformed offset. */
export function toWallClockMs({
  clips,
  clip,
  offset,
}: ToWallClockMsInput): number | null {
  const cited = clips.find((candidate) => candidate.index === clip);
  const match = CLIP_OFFSET_PATTERN.exec(offset.trim());
  if (cited === undefined || match === null) return null;

  const offsetMs = (Number(match[1]) * 60 + Number(match[2])) * 1_000;
  const clipMs = cited.endedAt.getTime() - cited.startedAt.getTime();
  return cited.startedAt.getTime() + Math.min(offsetMs, clipMs);
}
