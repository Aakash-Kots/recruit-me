import { CAPTURE_LATE_GRACE_MS } from "@/lib/constants/capture";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Ingest gating and the session record's cutoff both read this, so a record
// never freezes while an in-flight hook could still be accepted.
/** The last moment an ended capture scope still accepts events. */
export function resolveCaptureIngestCloseAt(endedAt: Date): Date {
  return new Date(endedAt.getTime() + CAPTURE_LATE_GRACE_MS);
}
