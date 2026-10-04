import { and, asc, count, desc, eq, gt, inArray, lt, or } from "drizzle-orm";
import { CAPTURE_EVENT_PAGE_SIZE } from "@/lib/constants/capture";
import {
  CaptureBodyField,
  CaptureEventPageDirection,
} from "@/lib/enums/capture";
import { toCaptureCapability } from "@/lib/helpers/capture/to-capture-capability";
import { toCaptureEventKind } from "@/lib/helpers/capture/to-capture-event-kind";
import { toCaptureSource } from "@/lib/helpers/capture/to-capture-source";
import { toAgentProviderKind } from "@/lib/helpers/workbench/to-agent-provider-kind";
import type {
  BusinessCaptureEventLog,
  CaptureEventCursor,
  CaptureEventKindCount,
  CaptureEventLogFilter,
  CaptureEventPageRequest,
  CaptureEventView,
  CaptureStreamView,
} from "@/lib/types/capture";
import { dbRead, type DbOrTransaction } from "@/server/db/client";
import { captureEvent, captureScope, captureStream } from "@/server/db/schema";
import { assertOrganizationMember } from "@/server/services/organizations/assert-organization-member";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ListBusinessCaptureEventsInput = {
  organizationId: string;
  actorUserId: string;
  assessmentId: string;
  filter: CaptureEventLogFilter;
  /** Null for the newest page. */
  page: CaptureEventPageRequest | null;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toCursor(
  event: CaptureEventView | undefined,
): CaptureEventCursor | null {
  return event ? { occurredAt: event.occurredAt, id: event.id } : null;
}

// The id breaks ties between events stamped the same millisecond, so a row
// never slips between two pages.
function toCursorCondition(page: CaptureEventPageRequest) {
  const compare = page.direction === CaptureEventPageDirection.Older ? lt : gt;
  return or(
    compare(captureEvent.occurredAt, page.cursor.occurredAt),
    and(
      eq(captureEvent.occurredAt, page.cursor.occurredAt),
      compare(captureEvent.id, page.cursor.id),
    ),
  );
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Keyset paged rather than offset: hooks keep appending while a reader pages,
// and a cursor stays put where an offset would shift under them.
/** One page of an assessment's raw capture events, newest first, beside its streams and how they split. */
export async function listBusinessCaptureEvents({
  organizationId,
  actorUserId,
  assessmentId,
  filter,
  page,
  database = dbRead,
}: ListBusinessCaptureEventsInput): Promise<BusinessCaptureEventLog> {
  await assertOrganizationMember({
    organizationId,
    userId: actorUserId,
    database,
  });

  const [scopeRow] = await database
    .select({
      id: captureScope.id,
      disclosureVersion: captureScope.disclosureVersion,
      startedAt: captureScope.startedAt,
      endedAt: captureScope.endedAt,
    })
    .from(captureScope)
    .where(
      and(
        eq(captureScope.assessmentId, assessmentId),
        eq(captureScope.organizationId, organizationId),
      ),
    )
    .limit(1);
  if (!scopeRow) {
    return {
      scope: null,
      streams: [],
      kindCounts: [],
      totalCount: 0,
      matchingCount: 0,
      events: [],
      newerCursor: null,
      olderCursor: null,
    };
  }

  const streamRows = await database
    .select({
      id: captureStream.id,
      source: captureStream.source,
      provider: captureStream.provider,
      sourceKey: captureStream.sourceKey,
      capabilities: captureStream.capabilities,
      eventCount: captureStream.eventCount,
      firstEventAt: captureStream.firstEventAt,
      lastEventAt: captureStream.lastEventAt,
    })
    .from(captureStream)
    .where(eq(captureStream.scopeId, scopeRow.id))
    .orderBy(asc(captureStream.firstEventAt), asc(captureStream.id));
  const streams = streamRows.flatMap((row): CaptureStreamView[] => {
    const source = toCaptureSource(row.source);
    if (source === null) return [];
    return [
      {
        ...row,
        source,
        provider:
          row.provider === null ? null : toAgentProviderKind(row.provider),
        capabilities: row.capabilities.flatMap((capability) => {
          const known = toCaptureCapability(capability);
          return known === null ? [] : [known];
        }),
      },
    ];
  });

  const scope = {
    disclosureVersion: scopeRow.disclosureVersion,
    startedAt: scopeRow.startedAt,
    endedAt: scopeRow.endedAt,
  };
  // Each stream keeps its own count as it appends, so the total needs no scan.
  const totalCount = streams.reduce(
    (sum, stream) => sum + stream.eventCount,
    0,
  );

  // A stream from another scope, or one that no longer exists, matches nothing
  // rather than falling back to every stream.
  const streamIds = streams.map((stream) => stream.id);
  const visibleStreamIds =
    filter.streamId === null
      ? streamIds
      : streamIds.filter((streamId) => streamId === filter.streamId);
  if (visibleStreamIds.length === 0) {
    return {
      scope,
      streams,
      kindCounts: [],
      totalCount,
      matchingCount: 0,
      events: [],
      newerCursor: null,
      olderCursor: null,
    };
  }

  // Counted per kind once, so the matching total is summed from it rather than
  // counted again under the kind filter.
  const countRows = await database
    .select({ kind: captureEvent.kind, count: count() })
    .from(captureEvent)
    .where(inArray(captureEvent.streamId, visibleStreamIds))
    .groupBy(captureEvent.kind);
  const kindCounts = countRows.flatMap((row): CaptureEventKindCount[] => {
    const kind = toCaptureEventKind(row.kind);
    return kind === null ? [] : [{ kind, count: row.count }];
  });
  const matchingCount = kindCounts
    .filter((entry) => filter.kind === null || entry.kind === filter.kind)
    .reduce((sum, entry) => sum + entry.count, 0);

  // Newer pages read upward from the cursor, then flip back to newest first.
  const isNewerPage = page?.direction === CaptureEventPageDirection.Newer;
  const order = isNewerPage ? asc : desc;
  const eventRows = await database
    .select({
      id: captureEvent.id,
      streamId: captureEvent.streamId,
      kind: captureEvent.kind,
      occurredAt: captureEvent.occurredAt,
      bodyRefs: captureEvent.bodyRefs,
      payload: captureEvent.payload,
    })
    .from(captureEvent)
    .where(
      and(
        inArray(captureEvent.streamId, visibleStreamIds),
        filter.kind === null ? undefined : eq(captureEvent.kind, filter.kind),
        page === null ? undefined : toCursorCondition(page),
      ),
    )
    .orderBy(order(captureEvent.occurredAt), order(captureEvent.id))
    .limit(CAPTURE_EVENT_PAGE_SIZE + 1);

  const hasMore = eventRows.length > CAPTURE_EVENT_PAGE_SIZE;
  const pageRows = eventRows.slice(0, CAPTURE_EVENT_PAGE_SIZE);
  const newestFirst = isNewerPage ? pageRows.toReversed() : pageRows;
  const events = newestFirst.flatMap((row): CaptureEventView[] => {
    const kind = toCaptureEventKind(row.kind);
    const source = streams.find((stream) => stream.id === row.streamId)?.source;
    if (kind === null || source === undefined) return [];
    return [
      {
        id: row.id,
        streamId: row.streamId,
        source,
        kind,
        occurredAt: row.occurredAt,
        bodyFields: Object.values(CaptureBodyField).filter(
          (field) => row.bodyRefs[field] !== undefined,
        ),
        payload: row.payload,
      },
    ];
  });

  // The extra row only says whether the log goes on past the far end; the near
  // end goes on whenever the page was reached by stepping from a cursor.
  const isNewestPage = page === null || (isNewerPage && !hasMore);
  const isOldestPage = !isNewerPage && !hasMore;

  return {
    scope,
    streams,
    kindCounts,
    totalCount,
    matchingCount,
    events,
    newerCursor: isNewestPage ? null : toCursor(events.at(0)),
    olderCursor: isOldestPage ? null : toCursor(events.at(-1)),
  };
}
