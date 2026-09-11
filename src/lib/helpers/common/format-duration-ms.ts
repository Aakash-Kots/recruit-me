// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Each unit is chosen from the rounded value, so 59.96 s reads as "1m 00s"
// rather than as "60.0 s".
/** A millisecond duration at a readable grain: "412 ms", "12.4 s", "3m 12s", "1h 04m". */
export function formatDurationMs(ms: number): string {
  if (ms < 0) return `−${formatDurationMs(-ms)}`;
  if (Math.round(ms) < 1_000) return `${Math.round(ms)} ms`;

  const tenthsOfSeconds = Math.round(ms / 100);
  if (tenthsOfSeconds < 600) return `${(tenthsOfSeconds / 10).toFixed(1)} s`;

  const seconds = Math.round(ms / 1_000);
  if (seconds < 3_600) {
    return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
  }

  const minutes = Math.round(ms / 60_000);
  return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
}
