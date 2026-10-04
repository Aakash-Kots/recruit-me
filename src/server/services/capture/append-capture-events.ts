import { eq, sql } from "drizzle-orm";
import type { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  CaptureBodyField,
  type CaptureScopeKind,
  type CaptureSource,
} from "@/lib/enums/capture";
import type { AgentProviderKind } from "@/lib/enums/workbench";
import { resolveStreamCapabilities } from "@/lib/helpers/capture/resolve-stream-capabilities";
import { toCaptureBody } from "@/lib/helpers/capture/to-capture-body";
import {
  toCaptureEventId,
  toCaptureStreamId,
} from "@/lib/helpers/capture/to-capture-ids";
import type { CaptureBody, CaptureEventInput } from "@/lib/types/capture";
import { db, type DbOrTransaction } from "@/server/db/client";
import { captureBody, captureEvent, captureStream } from "@/server/db/schema";
import { sendCaptureScopeAppended } from "@/server/services/capture/send-capture-scope-appended";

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
  bodies: CaptureBody[];
};

type PrepareCaptureEventInput = {
  streamId: string;
  event: CaptureEventInput;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function prepareCaptureEvent({
  streamId,
  event,
}: PrepareCaptureEventInput): Promise<PreparedCaptureEvent> {
  const { bodies, ...fields } = event;
  const fieldBodies = await Promise.all(
    Object.values(CaptureBodyField).flatMap((field) => {
      const text = bodies[field];
      return text === undefined
        ? []
        : [toCaptureBody(text).then((body) => ({ field, body }))];
    }),
  );
  return {
    row: {
      ...fields,
      id: await toCaptureEventId({ streamId, seq: event.seq }),
      streamId,
      bodyRefs: Object.fromEntries(
        fieldBodies.map(({ field, body }) => [field, body.sha256]),
      ),
    },
    bodies: fieldBodies.map(({ body }) => body),
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Bodies land in the same transaction as the events that name them, so a stored
// event never points at a missing body. Ids and body keys are derived, so a
// redelivery's rows are all ignored, leaving the stream's count and bounds as
// they were, and enqueues no projection.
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
    uniqueEvents.map((event) => prepareCaptureEvent({ streamId, event })),
  );
  // A Pre and Post edit hook in one batch share their edit_input body.
  const bodies = [
    ...new Map(
      prepared.flatMap((event) =>
        event.bodies.map((body) => [body.sha256, body] as const),
      ),
    ).values(),
  ];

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
    if (bodies.length > 0) {
      await transaction
        .insert(captureBody)
        .values(bodies.map((body) => ({ ...body, scopeId })))
        .onConflictDoNothing();
    }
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
