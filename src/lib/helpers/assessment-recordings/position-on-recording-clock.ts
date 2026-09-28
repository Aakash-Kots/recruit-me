import type { PositionOnRecordingClockInput } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An empty window counts as one millisecond wide, so a zero-length clock never
// divides by zero and everything lands at the start.
/** Where an instant falls on a recording's clock window, as a percentage clamped to 0–100. */
export function positionOnRecordingClock({
  clockWindow,
  atMs,
}: PositionOnRecordingClockInput): number {
  const windowStartMs = clockWindow.startedAt.getTime();
  const windowMs = Math.max(1, clockWindow.endedAt.getTime() - windowStartMs);
  return Math.min(100, Math.max(0, ((atMs - windowStartMs) / windowMs) * 100));
}
