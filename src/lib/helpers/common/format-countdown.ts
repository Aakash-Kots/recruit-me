// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Whole seconds as a short countdown: 300 → "5:00", 42 → "0:42"; negatives read as "0:00". */
export function formatCountdown(totalSeconds: number): string {
  const seconds = Math.max(0, Math.ceil(totalSeconds));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
