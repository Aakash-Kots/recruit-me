import { eq, sql } from "drizzle-orm";
import type { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import type { CaptureScopeKind, CaptureSource } from "@/lib/enums/capture";
import type { AgentProviderKind } from "@/lib/enums/workbench";
import { resolveStreamCapabilities } from "@/lib/helpers/capture/resolve-stream-capabilities";
import {
  toCaptureBlobKey,
  toCaptureEventId,
  toCaptureStreamId,
} from "@/lib/helpers/capture/to-capture-ids";
import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";
import type { CaptureBlobInput, CaptureEventInput } from "@/lib/types/capture";
import { db, type DbOrTransaction } from "@/server/db/client";
import { captureEvent, captureStream } from "@/server/db/schema";
import { sendCaptureScopeAppended } from "@/server/services/capture/send-capture-scope-appended";
import { uploadObject } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AppendCaptureEventsInput = {
  scopeId: string;
  scopeKind: CaptureScopeKind;
  source: CaptureSource;
  /** The agent that wrote the stream, or null for a source no one agent owns. */
  provider: AgentProviderKind | null;
  /** The source's own key for the stream: a session id, a worktree key. */
  sourceKey: string | null;
  /** The disclosure the scope was opened under, which bounds what is kept. */
  disclosureVersion: AssessmentDisclosureVersion;
  events: readonly CaptureEventInput[];
  database?: DbOrTransaction;
};

type PreparedCaptureEvent = {
  row: typeof captureEvent.$inferInsert;
  blob: CaptureBlobInput | null;
};

type PrepareCaptureEventInput = {
  scopeId: string;
  streamId: string;
  event: CaptureEventInput;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function prepareCaptureEvent({
  scopeId,
  streamId,
  event,
}: PrepareCaptureEventInput): Promise<PreparedCaptureEvent> {
  const { blob, ...fields } = event;
  const id = await toCaptureEventId({ streamId, seq: event.seq });
  return {
    row: {
      ...fields,
      id,
      streamId,
      blobKey: blob
        ? toCaptureBlobKey({ scopeId, streamId, eventId: id })
        : null,
      blobSha256: blob ? await toSha256Hex(blob.body) : null,
    },
    blob,
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Blobs land before any row, so a stored event never points at a missing body;
// a failed upload throws with nothing written and the source's retry starts
// over. Ids are derived, so a redelivery re-uploads to the same key and its
// rows are ignored, leaving the stream's count and bounds as they were, and
// enqueues no projection.
/** Append raw events to a scope's stream for one source, returning how many were new. */
export async function appendCaptureEvents({
  scopeId,
  scopeKind,
  source,
  provider,
  sourceKey,
  disclosureVersion,
  events,
  database = db,
}: AppendCaptureEventsInput): Promise<number> {
  const capabilities = resolveStreamCapabilities({
    scopeKind,
    source,
    disclosureVersion,
  });
  if (capabilities.length === 0 || events.length === 0) return 0;

  const streamId = await toCaptureStreamId({ scopeId, source, sourceKey });
  const uniqueEvents = events.filter(
    (event, index) =>
      events.findIndex((other) => other.seq === event.seq) === index,
  );
  const prepared = await Promise.all(
    uniqueEvents.map((event) =>
      prepareCaptureEvent({ scopeId, streamId, event }),
    ),
  );
  await Promise.all(
    prepared.flatMap(({ row, blob }) =>
      blob && row.blobKey
        ? [
            uploadObject({
              key: row.blobKey,
              body: new TextEncoder().encode(blob.body),
              contentType: blob.contentType,
            }),
          ]
        : [],
    ),
  );

  const insertedCount = await database.transaction(async (transaction) => {
    await transaction
      .insert(captureStream)
      .values({
        id: streamId,
        scopeId,
        source,
        provider,
        sourceKey,
        capabilities: [...capabilities],
      })
      .onConflictDoNothing();
    const inserted = await transaction
      .insert(captureEvent)
      .values(prepared.map(({ row }) => row))
      .onConflictDoNothing({
        target: [captureEvent.streamId, captureEvent.seq],
      })
      .returning({ occurredAt: captureEvent.occurredAt });
    if (inserted.length === 0) return 0;

    const occurredTimes = inserted.map(({ occurredAt }) =>
      occurredAt.getTime(),
    );
    const firstEventAt = new Date(Math.min(...occurredTimes));
    const lastEventAt = new Date(Math.max(...occurredTimes));
    await transaction
      .update(captureStream)
      .set({
        eventCount: sql`${captureStream.eventCount} + ${inserted.length}`,
        firstEventAt: sql`least(${captureStream.firstEventAt}, ${sql.param(firstEventAt, captureStream.firstEventAt)})`,
        lastEventAt: sql`greatest(${captureStream.lastEventAt}, ${sql.param(lastEventAt, captureStream.lastEventAt)})`,
      })
      .where(eq(captureStream.id, streamId));
    return inserted.length;
  });
  if (insertedCount > 0) void sendCaptureScopeAppended({ scopeId });
  return insertedCount;
}
