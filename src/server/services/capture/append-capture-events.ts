import { and, eq, inArray, sql } from "drizzle-orm";
import type { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  CaptureBodyField,
  CaptureFileContentKind,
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
import type {
  CaptureBody,
  CaptureEventInput,
  CaptureFileVersionInput,
} from "@/lib/types/capture";
import { db, type DbOrTransaction } from "@/server/db/client";
import {
  captureBody,
  captureEvent,
  captureFileVersion,
  captureStream,
} from "@/server/db/schema";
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
  /** The file versions a snapshot upload carried, stored with its window. */
  fileVersions?: readonly CaptureFileVersionInput[];
  database?: DbOrTransaction;
};

type PreparedCaptureEvent = {
  row: Omit<typeof captureEvent.$inferInsert, "ingestOrdinal">;
  bodies: CaptureBody[];
};

type PreparedFileVersion = {
  row: typeof captureFileVersion.$inferInsert;
  body: CaptureBody | null;
};

type PrepareFileVersionInput = {
  scopeId: string;
  version: CaptureFileVersionInput;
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

async function prepareFileVersion({
  scopeId,
  version,
}: PrepareFileVersionInput): Promise<PreparedFileVersion> {
  const body =
    version.contentKind === CaptureFileContentKind.Text
      ? await toCaptureBody(version.content)
      : null;
  return {
    row: {
      scopeId,
      gitSha: version.gitSha,
      contentKind: version.contentKind,
      byteSize: version.byteSize,
      bodySha256: body?.sha256 ?? null,
    },
    body,
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Bodies land in their events' transaction, so none is ever missing. The stream
// row lock serialises appends, so ordinals run on from event_count with no gap.
/** Append raw events to a scope's stream for one source, returning how many were new. */
export async function appendCaptureEvents({
  scopeId,
  scopeKind,
  source,
  provider,
  sourceKey,
  disclosureVersion,
  events,
  fileVersions = [],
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
  const preparedVersions = await Promise.all(
    fileVersions.map((version) => prepareFileVersion({ scopeId, version })),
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
    const [stream] = await transaction
      .select({ eventCount: captureStream.eventCount })
      .from(captureStream)
      .where(eq(captureStream.id, streamId))
      .for("update");
    const existing = await transaction
      .select({ seq: captureEvent.seq })
      .from(captureEvent)
      .where(
        and(
          eq(captureEvent.streamId, streamId),
          inArray(
            captureEvent.seq,
            prepared.map(({ row }) => row.seq),
          ),
        ),
      );
    const existingSeqs = new Set(existing.map(({ seq }) => seq));
    const inserted = prepared.filter(({ row }) => !existingSeqs.has(row.seq));

    // A Pre and Post edit hook in one batch share their edit_input body.
    const bodies = [
      ...new Map(
        [
          ...inserted.flatMap((event) => event.bodies),
          ...preparedVersions.flatMap(({ body }) => (body ? [body] : [])),
        ].map((body) => [body.sha256, body] as const),
      ).values(),
    ];
    if (bodies.length > 0) {
      await transaction
        .insert(captureBody)
        .values(bodies.map((body) => ({ ...body, scopeId })))
        .onConflictDoNothing();
    }
    if (preparedVersions.length > 0) {
      await transaction
        .insert(captureFileVersion)
        .values(preparedVersions.map(({ row }) => row))
        .onConflictDoNothing();
    }
    if (inserted.length === 0) return 0;

    const eventCount = stream?.eventCount ?? 0;
    await transaction.insert(captureEvent).values(
      inserted.map(({ row }, index) => ({
        ...row,
        ingestOrdinal: eventCount + index + 1,
      })),
    );

    const occurredTimes = inserted.map(({ row }) => row.occurredAt.getTime());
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
