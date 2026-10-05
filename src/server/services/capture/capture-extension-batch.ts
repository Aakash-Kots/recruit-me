import { CAPTURE_EXTENSION_DISCLOSURE_VERSIONS } from "@/lib/constants/capture";
import { CaptureScopeKind, CaptureSource } from "@/lib/enums/capture";
import { toExtensionCaptureEvent } from "@/lib/helpers/capture/to-extension-capture-event";
import {
  harnessExtensionEventSchema,
  type HarnessTelemetryBatch,
} from "@/lib/schemas";
import type { AuthenticatedHarness } from "@/lib/types/harness";
import type { SessionEventIngestResult } from "@/lib/types/workbench";
import { appendCaptureEvents } from "@/server/services/capture/append-capture-events";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CaptureExtensionBatchInput = {
  harness: Pick<
    AuthenticatedHarness,
    "scopeId" | "disclosureVersion" | "scopeStartedAt"
  >;
  batch: HarnessTelemetryBatch;
  receivedAt: Date;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// A batch outside the disclosure is still answered, all rejected, so the
// extension drains its queue instead of retrying events nothing will store.
/** Append one editor extension batch to its scope's raw capture stream, counting what was kept. */
export async function captureExtensionBatch({
  harness,
  batch,
  receivedAt,
}: CaptureExtensionBatchInput): Promise<SessionEventIngestResult> {
  if (
    !CAPTURE_EXTENSION_DISCLOSURE_VERSIONS.includes(harness.disclosureVersion)
  ) {
    return {
      acceptedCount: 0,
      duplicateCount: 0,
      rejectedCount: batch.events.length,
    };
  }
  const sentAt = new Date(batch.sentAt);
  const events = batch.events.flatMap((event) => {
    const parsed = harnessExtensionEventSchema.safeParse(event);
    return parsed.success
      ? [
          toExtensionCaptureEvent({
            event: parsed.data,
            sentAt,
            receivedAt,
            scopeStartedAt: harness.scopeStartedAt,
          }),
        ]
      : [];
  });

  const insertedCount = await appendCaptureEvents({
    scopeId: harness.scopeId,
    scopeKind: CaptureScopeKind.Assessment,
    source: CaptureSource.EditorExtension,
    provider: null,
    sourceKey: null,
    disclosureVersion: harness.disclosureVersion,
    events,
  });
  return {
    acceptedCount: insertedCount,
    duplicateCount: events.length - insertedCount,
    rejectedCount: batch.events.length - events.length,
  };
}
