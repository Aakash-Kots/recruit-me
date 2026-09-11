import { TelemetrySendOutcomeKind } from "@/lib/enums/workbench";
import type {
  TelemetryResponse,
  TelemetrySendOutcome,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A 4xx other than 401 and 429 means the batch itself is wrong, and resending
// the same bytes cannot fix it, so it is dropped rather than wedging the queue.
/** Decide what a telemetry queue does with a batch from the edge's answer. */
export function classifyTelemetryResponse({
  status,
  retryAfter,
}: TelemetryResponse): TelemetrySendOutcome {
  if (status >= 200 && status < 300) {
    return { kind: TelemetrySendOutcomeKind.Accepted };
  }
  if (status === 401) return { kind: TelemetrySendOutcomeKind.Stop };

  if (status === 429 || status >= 500) {
    const retryAfterSeconds = Number(retryAfter);
    const hasRetryAfter =
      retryAfter !== null &&
      retryAfter.trim() !== "" &&
      Number.isFinite(retryAfterSeconds) &&
      retryAfterSeconds >= 0;

    return {
      kind: TelemetrySendOutcomeKind.Retry,
      retryAfterMs: hasRetryAfter ? Math.round(retryAfterSeconds * 1000) : null,
    };
  }

  return { kind: TelemetrySendOutcomeKind.Drop };
}
