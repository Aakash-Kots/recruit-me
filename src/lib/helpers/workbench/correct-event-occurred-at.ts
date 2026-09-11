import { WORKBENCH_TELEMETRY_SKEW_CORRECTION_MIN_MS } from "@/lib/constants/workbench";
import type { CorrectEventOccurredAtInput } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Shift before clamping: every event in a batch moves by the same skew, so the
// batch keeps its internal order instead of piling onto `receivedAt`.
/** Translate one event's emitter-clock time onto the server's clock. */
export function correctEventOccurredAt({
  occurredAt,
  sentAt,
  receivedAt,
  acceptedAt,
}: CorrectEventOccurredAtInput): Date {
  const skewMs = receivedAt.getTime() - sentAt.getTime();
  const shiftMs =
    Math.abs(skewMs) >= WORKBENCH_TELEMETRY_SKEW_CORRECTION_MIN_MS ? skewMs : 0;
  const shiftedMs = occurredAt.getTime() + shiftMs;

  return new Date(
    Math.min(Math.max(shiftedMs, acceptedAt.getTime()), receivedAt.getTime()),
  );
}
