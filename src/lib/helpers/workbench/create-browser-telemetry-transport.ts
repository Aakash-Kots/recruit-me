import { AppRoute } from "@/lib/enums/routes";
import { TelemetrySendMode, TelemetrySendOutcomeKind } from "@/lib/enums/workbench";
import { classifyTelemetryResponse } from "@/lib/helpers/workbench/classify-telemetry-response";
import type { BrowserTelemetryBatch } from "@/lib/schemas";
import type {
  TelemetryQueueBatch,
  TelemetrySendOutcome,
  TelemetryTransport,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Every mode sends JSON as text/plain: that is the only type sendBeacon can post
// without a CORS preflight, and the edge reads one body shape whatever the mode.
/** Build the transport a workbench tab's telemetry queue posts its batches through. */
export function createBrowserTelemetryTransport(
  assessmentId: string,
): TelemetryTransport {
  return async ({ mode, events }: TelemetryQueueBatch): Promise<TelemetrySendOutcome> => {
    const batch: BrowserTelemetryBatch = {
      assessmentId,
      sentAt: new Date().toISOString(),
      events,
    };
    const body = JSON.stringify(batch);

    // A beacon's answer never reaches the page, so queuing it is the whole success.
    if (mode === TelemetrySendMode.Beacon) {
      return navigator.sendBeacon(AppRoute.WorkbenchTelemetry, body)
        ? { kind: TelemetrySendOutcomeKind.Accepted }
        : { kind: TelemetrySendOutcomeKind.Retry, retryAfterMs: null };
    }

    const response = await fetch(AppRoute.WorkbenchTelemetry, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body,
      keepalive: mode === TelemetrySendMode.Keepalive,
    });
    return classifyTelemetryResponse({
      status: response.status,
      retryAfter: response.headers.get("retry-after"),
    });
  };
}
