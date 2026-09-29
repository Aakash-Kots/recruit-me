// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FormatRecordingOffsetInput = {
  at: Date;
  clockStartedAt: Date;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Floored, so a moment never labels a second the recording hasn't reached; minutes
// run past 59 rather than rolling into hours, like the player's own timeline.
/** How far into the assessment clock an instant sits, as `mm:ss`; before the start reads `00:00`. */
export function formatRecordingOffset({ at, clockStartedAt }: FormatRecordingOffsetInput): string {
  const totalSeconds = Math.floor(Math.max(0, at.getTime() - clockStartedAt.getTime()) / 1_000);
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}
