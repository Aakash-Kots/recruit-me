import { beforeEach, describe, expect, test, vi } from "vitest";
import { CAPTURE_EVENT_PAGE_SIZE } from "@/lib/constants/capture";
import {
  CaptureBodyField,
  CaptureCapability,
  CaptureEventKind,
  CaptureEventPageDirection,
  CaptureSource,
} from "@/lib/enums/capture";
import { AgentProviderKind } from "@/lib/enums/workbench";
import type { CaptureBodyRefs } from "@/lib/schemas";
import type {
  CaptureEventLogFilter,
  CaptureEventPageRequest,
} from "@/lib/types/capture";
import {
  createRecordingDatabase,
  type RecordedQuery,
  toWhereParams,
} from "../_recording-database";

const { assertOrganizationMemberMock } = vi.hoisted(() => ({
  assertOrganizationMemberMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/organizations/assert-organization-member", () => ({
  assertOrganizationMember: assertOrganizationMemberMock,
}));

const { listBusinessCaptureEvents } = await import(
  "@/server/services/capture/list-business-capture-events"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EventRow = {
  id: string;
  streamId: string;
  kind: string;
  occurredAt: Date;
  bodyRefs: CaptureBodyRefs;
  payload: Record<string, unknown>;
};

type ListInput = {
  hasScope?: boolean;
  filter?: CaptureEventLogFilter;
  page?: CaptureEventPageRequest | null;
  eventRows?: EventRow[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const HOOK_STREAM_ID = "stream_hooks";

const SNAPSHOT_STREAM_ID = "stream_snapshots";

const STARTED_AT = new Date("2026-10-02T09:00:00.000Z");

const NO_FILTER: CaptureEventLogFilter = { streamId: null, kind: null };

const STREAM_ROWS = [
  {
    id: HOOK_STREAM_ID,
    source: CaptureSource.AgentHooks,
    provider: AgentProviderKind.ClaudeCode,
    sourceKey: "session-1",
    capabilities: [CaptureCapability.Prompts, "retired_capability"],
    eventCount: 7,
    firstEventAt: STARTED_AT,
    lastEventAt: STARTED_AT,
  },
  {
    id: SNAPSHOT_STREAM_ID,
    source: CaptureSource.WorkingTreeSnapshot,
    provider: null,
    sourceKey: "worktree-1",
    capabilities: [CaptureCapability.WorkingTree],
    eventCount: 3,
    firstEventAt: STARTED_AT,
    lastEventAt: STARTED_AT,
  },
];

const COUNT_ROWS = [
  { kind: CaptureEventKind.HookUserPromptSubmit, count: 4 },
  { kind: CaptureEventKind.HookStop, count: 3 },
  { kind: CaptureEventKind.SnapshotWindow, count: 3 },
];

const CURSOR = {
  occurredAt: new Date("2026-10-02T10:00:00.000Z"),
  id: "event_cursor",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Each row a minute apart, in whichever order the read asked for.
function eventRowsOf(length: number, isAscending = false): EventRow[] {
  return Array.from({ length }, (_, index) => {
    const minute = isAscending ? index : length - index;
    return {
      id: `event_${String(minute).padStart(3, "0")}`,
      streamId: index % 2 === 0 ? HOOK_STREAM_ID : SNAPSHOT_STREAM_ID,
      kind:
        index % 2 === 0
          ? CaptureEventKind.HookUserPromptSubmit
          : CaptureEventKind.SnapshotWindow,
      occurredAt: new Date(STARTED_AT.getTime() + minute * 60_000),
      bodyRefs:
        index === 0
          ? { [CaptureBodyField.Prompt]: "a".repeat(64) }
          : {},
      payload: { prompt_char_count: 6 },
    };
  });
}

// The event table is read twice: its per-kind counts, then the page itself.
function list({
  hasScope = true,
  filter = NO_FILTER,
  page = null,
  eventRows = eventRowsOf(2),
}: ListInput) {
  let eventReads = 0;
  const recording = createRecordingDatabase((query: RecordedQuery) => {
    switch (query.table) {
      case "capture_scope":
        return hasScope
          ? [
              {
                id: "scope_1",
                disclosureVersion: 8,
                startedAt: STARTED_AT,
                endedAt: null,
              },
            ]
          : [];
      case "capture_stream":
        return STREAM_ROWS;
      case "capture_event":
        eventReads += 1;
        return eventReads === 1 ? COUNT_ROWS : eventRows;
      default:
        return [];
    }
  });
  const result = listBusinessCaptureEvents({
    organizationId: "org_1",
    actorUserId: "user_1",
    assessmentId: "asm_1",
    filter,
    page,
    database: recording.database,
  });
  return { result, queries: recording.queries };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("listBusinessCaptureEvents", () => {
  beforeEach(() => {
    assertOrganizationMemberMock.mockReset().mockResolvedValue({});
  });

  test("an attempt with no scope yet has an empty log", async () => {
    const { result, queries } = list({ hasScope: false });

    await expect(result).resolves.toEqual({
      scope: null,
      streams: [],
      kindCounts: [],
      totalCount: 0,
      matchingCount: 0,
      events: [],
      newerCursor: null,
      olderCursor: null,
    });
    expect(queries().map((query) => query.table)).toEqual(["capture_scope"]);
  });

  test("a non-member is refused before anything is read", async () => {
    assertOrganizationMemberMock.mockRejectedValue(new Error("not a member"));
    const { result, queries } = list({});

    await expect(result).rejects.toThrow("not a member");
    expect(queries()).toEqual([]);
  });

  test("reads the scope's streams, counts and newest events", async () => {
    const { result, queries } = list({});

    const log = await result;
    expect(toWhereParams(queries()[0] as RecordedQuery)).toEqual([
      "asm_1",
      "org_1",
    ]);
    expect(log.scope).toEqual({
      disclosureVersion: 8,
      startedAt: STARTED_AT,
      endedAt: null,
    });
    expect(log.streams.map((stream) => stream.capabilities)).toEqual([
      [CaptureCapability.Prompts],
      [CaptureCapability.WorkingTree],
    ]);
    expect(log.streams[1]?.provider).toBeNull();
    expect(log.totalCount).toBe(10);
    expect(log.matchingCount).toBe(10);
    expect(log.events.map((event) => event.source)).toEqual([
      CaptureSource.AgentHooks,
      CaptureSource.WorkingTreeSnapshot,
    ]);
    expect(log.events.map((event) => event.bodyFields)).toEqual([
      [CaptureBodyField.Prompt],
      [],
    ]);
    expect(log.newerCursor).toBeNull();
    expect(log.olderCursor).toBeNull();
  });

  test("a full newest page points older at its last event", async () => {
    const { result } = list({
      eventRows: eventRowsOf(CAPTURE_EVENT_PAGE_SIZE + 1),
    });

    const log = await result;
    const last = log.events.at(-1);
    expect(log.events).toHaveLength(CAPTURE_EVENT_PAGE_SIZE);
    expect(log.newerCursor).toBeNull();
    expect(log.olderCursor).toEqual({
      occurredAt: last?.occurredAt,
      id: last?.id,
    });
  });

  test("an older page steps back from its cursor and can step forward again", async () => {
    const { result, queries } = list({
      page: { direction: CaptureEventPageDirection.Older, cursor: CURSOR },
    });

    const log = await result;
    const eventRead = queries().at(-1) as RecordedQuery;
    expect(toWhereParams(eventRead)).toContain(CURSOR.id);
    expect(log.newerCursor?.id).toBe(log.events[0]?.id);
    expect(log.olderCursor).toBeNull();
  });

  test("a newer page reads upward, then shows newest first", async () => {
    const { result } = list({
      page: { direction: CaptureEventPageDirection.Newer, cursor: CURSOR },
      eventRows: eventRowsOf(CAPTURE_EVENT_PAGE_SIZE + 1, true),
    });

    const log = await result;
    const times = log.events.map((event) => event.occurredAt.getTime());
    expect(times).toEqual(times.toSorted((left, right) => right - left));
    expect(log.events.map((event) => event.id)).not.toContain(
      `event_${String(CAPTURE_EVENT_PAGE_SIZE).padStart(3, "0")}`,
    );
    expect(log.newerCursor?.id).toBe(log.events[0]?.id);
    expect(log.olderCursor?.id).toBe(log.events.at(-1)?.id);
  });

  test("the newest page reached by stepping newer has nothing newer", async () => {
    const { result } = list({
      page: { direction: CaptureEventPageDirection.Newer, cursor: CURSOR },
      eventRows: eventRowsOf(2, true),
    });

    const log = await result;
    expect(log.newerCursor).toBeNull();
    expect(log.olderCursor?.id).toBe(log.events.at(-1)?.id);
  });

  test("a kind filter narrows the page and its matching total", async () => {
    const { result, queries } = list({
      filter: { streamId: null, kind: CaptureEventKind.HookStop },
    });

    const log = await result;
    expect(log.matchingCount).toBe(3);
    expect(log.kindCounts).toHaveLength(3);
    expect(toWhereParams(queries().at(-1) as RecordedQuery)).toContain(
      CaptureEventKind.HookStop,
    );
  });

  test("a stream filter reads only that stream", async () => {
    const { result, queries } = list({
      filter: { streamId: SNAPSHOT_STREAM_ID, kind: null },
    });

    await result;
    const eventReads = queries().filter(
      (query) => query.table === "capture_event",
    );
    expect(eventReads.map(toWhereParams)).toEqual([
      [SNAPSHOT_STREAM_ID],
      [SNAPSHOT_STREAM_ID],
    ]);
  });

  test("a stream outside the scope matches nothing", async () => {
    const { result, queries } = list({
      filter: { streamId: "stream_elsewhere", kind: null },
    });

    const log = await result;
    expect(log.events).toEqual([]);
    expect(log.matchingCount).toBe(0);
    expect(log.totalCount).toBe(10);
    expect(queries().some((query) => query.table === "capture_event")).toBe(
      false,
    );
  });
});
