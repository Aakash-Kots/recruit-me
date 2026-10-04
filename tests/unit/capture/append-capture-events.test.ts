import { beforeEach, describe, expect, test, vi } from "vitest";
import { CAPTURE_HOOK_PAYLOAD_VERSION } from "@/lib/constants/capture";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  CaptureBodyField,
  CaptureEventKind,
  CaptureFileContentKind,
  CaptureScopeKind,
  CaptureSource,
} from "@/lib/enums/capture";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { toCaptureStreamId } from "@/lib/helpers/capture/to-capture-ids";
import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";
import type { CaptureHookPayload } from "@/lib/schemas";
import type {
  CaptureEventBodies,
  CaptureEventInput,
  CaptureFileVersionInput,
} from "@/lib/types/capture";
import { appendCaptureEvents } from "@/server/services/capture/append-capture-events";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  withRecordedTransaction,
} from "../_recording-database";

const { sendCaptureScopeAppendedMock } = vi.hoisted(() => ({
  sendCaptureScopeAppendedMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/services/capture/send-capture-scope-appended", () => ({
  sendCaptureScopeAppended: sendCaptureScopeAppendedMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AppendInput = {
  events: readonly CaptureEventInput[];
  /** The seqs the stream doesn't hold yet; every one when omitted. */
  newSeqs?: readonly string[];
  /** The events the stream already counts, under its lock. */
  eventCount?: number;
  fileVersions?: readonly CaptureFileVersionInput[];
  disclosureVersion?: AssessmentDisclosureVersion;
  scopeKind?: CaptureScopeKind;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SCOPE_ID = "scope_1";

const SESSION_ID = "session-1";

const FIRST_AT = new Date("2026-10-02T09:00:00.000Z");

const LATER_AT = new Date("2026-10-02T09:05:00.000Z");

const PROMPT_PAYLOAD: CaptureHookPayload = {
  hook_event_name: ClaudeHookEventName.UserPromptSubmit,
  blocked: false,
  prompt_truncated: false,
  prompt_char_count: 6,
  prompt_word_count: 2,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function eventOf(
  seq: string,
  occurredAt: Date = FIRST_AT,
  bodies: CaptureEventBodies = {},
): CaptureEventInput {
  return {
    seq,
    kind: CaptureEventKind.HookUserPromptSubmit,
    payloadVersion: CAPTURE_HOOK_PAYLOAD_VERSION,
    payload: PROMPT_PAYLOAD,
    bodies,
    emitterOccurredAt: null,
    sentAt: null,
    receivedAt: occurredAt,
    occurredAt,
  };
}

function isSelectOf(query: RecordedQuery, table: string): boolean {
  return query.operation === RecordedOperation.Select && query.table === table;
}

function isEventInsert(query: RecordedQuery): boolean {
  return (
    query.operation === RecordedOperation.Insert &&
    query.table === "capture_event"
  );
}

// The seq lookup answers with every event the stream already holds.
function append({
  events,
  newSeqs,
  eventCount = 0,
  fileVersions,
  disclosureVersion = AssessmentDisclosureVersion.V8,
  scopeKind = CaptureScopeKind.Assessment,
}: AppendInput) {
  const recording = createRecordingDatabase((query) => {
    if (isSelectOf(query, "capture_stream")) return [{ eventCount }];
    if (isSelectOf(query, "capture_event")) {
      return events
        .filter(({ seq }) => newSeqs !== undefined && !newSeqs.includes(seq))
        .map(({ seq }) => ({ seq }));
    }
    return [];
  });
  const result = appendCaptureEvents({
    scopeId: SCOPE_ID,
    scopeKind,
    source: CaptureSource.AgentHooks,
    provider: AgentProviderKind.ClaudeCode,
    sourceKey: SESSION_ID,
    disclosureVersion,
    events,
    fileVersions,
    database: withRecordedTransaction(recording.database),
  });
  return { result, queries: recording.queries };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("appendCaptureEvents", () => {
  beforeEach(() => {
    sendCaptureScopeAppendedMock.mockReset().mockResolvedValue(undefined);
  });

  test("a first event opens the stream, appends, and counts it in one transaction", async () => {
    const { result, queries } = append({ events: [eventOf("seq-1")] });

    await expect(result).resolves.toBe(1);
    const [stream, lock, seqs, events, bump] = queries();
    expect(queries()).toHaveLength(5);
    expect(queries().every((query) => query.transactionDepth === 1)).toBe(true);
    expect(stream).toMatchObject({
      operation: RecordedOperation.Insert,
      table: "capture_stream",
      isConflictIgnored: true,
      values: [
        {
          id: await toCaptureStreamId({
            scopeId: SCOPE_ID,
            source: CaptureSource.AgentHooks,
            sourceKey: SESSION_ID,
          }),
          scopeId: SCOPE_ID,
          source: CaptureSource.AgentHooks,
          provider: AgentProviderKind.ClaudeCode,
          sourceKey: SESSION_ID,
          capabilities: expect.arrayContaining(["edits"]),
        },
      ],
    });
    expect(lock).toMatchObject({
      operation: RecordedOperation.Select,
      table: "capture_stream",
    });
    expect(seqs).toMatchObject({
      operation: RecordedOperation.Select,
      table: "capture_event",
    });
    expect(events).toMatchObject({
      operation: RecordedOperation.Insert,
      table: "capture_event",
      values: [expect.objectContaining({ seq: "seq-1", ingestOrdinal: 1 })],
    });
    expect(bump).toMatchObject({
      operation: RecordedOperation.Update,
      table: "capture_stream",
    });
    expect(sendCaptureScopeAppendedMock).toHaveBeenCalledExactlyOnceWith({
      scopeId: SCOPE_ID,
    });
  });

  test("a redelivered event changes nothing on the stream", async () => {
    const { result, queries } = append({
      events: [eventOf("seq-1")],
      newSeqs: [],
    });

    await expect(result).resolves.toBe(0);
    expect(queries().map((query) => query.operation)).toEqual([
      RecordedOperation.Insert,
      RecordedOperation.Select,
      RecordedOperation.Select,
    ]);
    expect(sendCaptureScopeAppendedMock).not.toHaveBeenCalled();
  });

  test("a batch half redelivered counts only its new events", async () => {
    const { result, queries } = append({
      events: [eventOf("seq-1"), eventOf("seq-2", LATER_AT)],
      newSeqs: ["seq-2"],
    });

    await expect(result).resolves.toBe(1);
    expect(queries().find(isEventInsert)?.values).toEqual([
      expect.objectContaining({ seq: "seq-2" }),
    ]);
  });

  test("new events take the stream's next ordinals in batch order", async () => {
    const { result, queries } = append({
      events: [eventOf("seq-7", LATER_AT), eventOf("seq-8", FIRST_AT)],
      eventCount: 6,
    });

    await expect(result).resolves.toBe(2);
    expect(
      queries()
        .find(isEventInsert)
        ?.values.map(({ seq, ingestOrdinal }) => [seq, ingestOrdinal]),
    ).toEqual([
      ["seq-7", 7],
      ["seq-8", 8],
    ]);
  });

  test("a snapshot's file versions are stored with their text as bodies", async () => {
    const versions: CaptureFileVersionInput[] = [
      {
        gitSha: "1".repeat(40),
        byteSize: 3,
        contentKind: CaptureFileContentKind.Text,
        content: "abc",
      },
      {
        gitSha: "2".repeat(40),
        byteSize: 3,
        contentKind: CaptureFileContentKind.Binary,
      },
    ];
    const { result, queries } = append({
      events: [eventOf("seq-1")],
      fileVersions: versions,
    });

    await result;
    const sha256 = await toSha256Hex("abc");
    expect(
      queries().find((query) => query.table === "capture_body")?.values,
    ).toEqual([{ scopeId: SCOPE_ID, sha256, content: "abc" }]);
    expect(
      queries().find((query) => query.table === "capture_file_version"),
    ).toMatchObject({
      isConflictIgnored: true,
      values: [
        {
          scopeId: SCOPE_ID,
          gitSha: "1".repeat(40),
          contentKind: CaptureFileContentKind.Text,
          byteSize: 3,
          bodySha256: sha256,
        },
        {
          scopeId: SCOPE_ID,
          gitSha: "2".repeat(40),
          contentKind: CaptureFileContentKind.Binary,
          byteSize: 3,
          bodySha256: null,
        },
      ],
    });
  });

  test("a source the disclosure never covered writes nothing", async () => {
    const { result, queries } = append({
      events: [eventOf("seq-1", FIRST_AT, { [CaptureBodyField.Prompt]: "x" })],
      disclosureVersion: AssessmentDisclosureVersion.V2,
    });

    await expect(result).resolves.toBe(0);
    expect(queries()).toEqual([]);
  });

  test("a follow-up scope captures no agent events", async () => {
    const { result, queries } = append({
      events: [eventOf("seq-1")],
      scopeKind: CaptureScopeKind.FollowUp,
    });

    await expect(result).resolves.toBe(0);
    expect(queries()).toEqual([]);
  });

  test("writes each body in the transaction, before the event that names it", async () => {
    const { result, queries } = append({
      events: [eventOf("seq-1", FIRST_AT, { [CaptureBodyField.Prompt]: "fix it" })],
    });

    await result;
    const sha256 = await toSha256Hex("fix it");
    const tables = queries().map((query) => query.table);
    expect(queries().every((query) => query.transactionDepth === 1)).toBe(true);
    expect(tables.indexOf("capture_body")).toBeLessThan(
      queries().findIndex(isEventInsert),
    );
    expect(queries().find((query) => query.table === "capture_body")).toMatchObject({
      operation: RecordedOperation.Insert,
      isConflictIgnored: true,
      values: [{ scopeId: SCOPE_ID, sha256, content: "fix it" }],
    });
    expect(queries().find(isEventInsert)?.values[0]).toMatchObject({
      bodyRefs: { [CaptureBodyField.Prompt]: sha256 },
    });
  });

  test("a text two events share is written once", async () => {
    const { result, queries } = append({
      events: [
        eventOf("seq-1", FIRST_AT, { [CaptureBodyField.EditInput]: "{}" }),
        eventOf("seq-2", LATER_AT, { [CaptureBodyField.EditInput]: "{}" }),
      ],
    });

    await result;
    const bodyInserts = queries().filter(
      (query) => query.table === "capture_body",
    );
    expect(bodyInserts).toHaveLength(1);
    expect(bodyInserts[0]?.values).toHaveLength(1);
  });

  test("a NUL is replaced before the body is hashed", async () => {
    const { result, queries } = append({
      events: [
        eventOf("seq-1", FIRST_AT, { [CaptureBodyField.EditOriginalFile]: "a\u0000b" }),
      ],
    });

    await result;
    expect(
      queries().find((query) => query.table === "capture_body")?.values,
    ).toEqual([
      {
        scopeId: SCOPE_ID,
        sha256: await toSha256Hex("a\uFFFDb"),
        content: "a\uFFFDb",
      },
    ]);
  });

  test("a seq repeated within one batch is appended once", async () => {
    const { result, queries } = append({
      events: [eventOf("seq-1"), eventOf("seq-1", LATER_AT)],
    });

    await expect(result).resolves.toBe(1);
    expect(queries().find(isEventInsert)?.values).toHaveLength(1);
  });
});
