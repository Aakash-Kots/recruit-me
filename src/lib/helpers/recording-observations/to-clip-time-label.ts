import type { RecordingObservationClip } from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToClipTimeLabelInput = {
  clips: readonly RecordingObservationClip[];
  at: Date;
};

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
