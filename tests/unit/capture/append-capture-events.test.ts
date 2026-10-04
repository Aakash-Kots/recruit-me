import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  CaptureEventKind,
  CaptureScopeKind,
  CaptureSource,
} from "@/lib/enums/capture";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import { AgentProviderKind } from "@/lib/enums/workbench";
import {
  toCaptureBlobKey,
  toCaptureEventId,
  toCaptureStreamId,
} from "@/lib/helpers/capture/to-capture-ids";
import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";
import type { CaptureHookPayload } from "@/lib/schemas";
import type { CaptureEventInput } from "@/lib/types/capture";
import { appendCaptureEvents } from "@/server/services/capture/append-capture-events";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  withRecordedTransaction,
} from "../_recording-database";

const { uploadObjectMock, sendCaptureScopeAppendedMock } = vi.hoisted(() => ({
  uploadObjectMock: vi.fn(),
  sendCaptureScopeAppendedMock: vi.fn(),
}));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/storage", () => ({ uploadObject: uploadObjectMock }));
vi.mock("@/server/services/capture/send-capture-scope-appended", () => ({
  sendCaptureScopeAppended: sendCaptureScopeAppendedMock,
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AppendInput = {
  events: readonly CaptureEventInput[];
  /** The seqs the event insert reports as new; every one when omitted. */
  newSeqs?: readonly string[];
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
  prompt: "fix it",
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
  blobBody: string | null = null,
): CaptureEventInput {
  return {
    seq,
    kind: CaptureEventKind.HookUserPromptSubmit,
    payloadVersion: 1,
    payload: PROMPT_PAYLOAD,
    blob:
      blobBody === null
        ? null
        : { body: blobBody, contentType: "application/json" },
    emitterOccurredAt: null,
    sentAt: null,
    receivedAt: occurredAt,
    occurredAt,
  };
}

function isEventInsert(query: RecordedQuery): boolean {
  return (
    query.operation === RecordedOperation.Insert &&
    query.table === "capture_event"
  );
}

// The event insert returns only the rows the database did not already hold.
function append({
  events,
  newSeqs,
  disclosureVersion = AssessmentDisclosureVersion.V8,
  scopeKind = CaptureScopeKind.Assessment,
}: AppendInput) {
  const recording = createRecordingDatabase((query) =>
    isEventInsert(query)
      ? query.values
          .filter((row) => !newSeqs || newSeqs.includes(String(row.seq)))
          .map((row) => ({ occurredAt: row.occurredAt }))
      : [],
  );
  const result = appendCaptureEvents({
    scopeId: SCOPE_ID,
    scopeKind,
    source: CaptureSource.AgentHooks,
    provider: AgentProviderKind.ClaudeCode,
    sourceKey: SESSION_ID,
    disclosureVersion,
    events,
    database: withRecordedTransaction(recording.database),
  });
  return { result, queries: recording.queries };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("appendCaptureEvents", () => {
  beforeEach(() => {
    uploadObjectMock.mockReset().mockResolvedValue("key");
    sendCaptureScopeAppendedMock.mockReset().mockResolvedValue(undefined);
  });

  test("a first event opens the stream, appends, and counts it in one transaction", async () => {
    const { result, queries } = append({ events: [eventOf("seq-1")] });

    await expect(result).resolves.toBe(1);
    const [stream, events, bump] = queries();
    expect(queries()).toHaveLength(3);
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
    expect(events).toMatchObject({
      table: "capture_event",
      conflictTarget: ["stream_id", "seq"],
      isReturning: true,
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
      RecordedOperation.Insert,
    ]);
    expect(sendCaptureScopeAppendedMock).not.toHaveBeenCalled();
  });

  test("a batch half redelivered counts only its new events", async () => {
    const { result } = append({
      events: [eventOf("seq-1"), eventOf("seq-2", LATER_AT)],
      newSeqs: ["seq-2"],
    });

    await expect(result).resolves.toBe(1);
  });

  test("a source the disclosure never covered writes and uploads nothing", async () => {
    const { result, queries } = append({
      events: [eventOf("seq-1", FIRST_AT, "{}")],
      disclosureVersion: AssessmentDisclosureVersion.V2,
    });

    await expect(result).resolves.toBe(0);
    expect(queries()).toEqual([]);
    expect(uploadObjectMock).not.toHaveBeenCalled();
  });

  test("a follow-up scope captures no agent events", async () => {
    const { result, queries } = append({
      events: [eventOf("seq-1")],
      scopeKind: CaptureScopeKind.FollowUp,
    });

    await expect(result).resolves.toBe(0);
    expect(queries()).toEqual([]);
  });

  test("uploads a blob under the scope's prefix before writing its row", async () => {
    const queriesAtUpload: number[] = [];
    const { result, queries } = append({
      events: [eventOf("seq-1", FIRST_AT, '{"content":"x"}')],
    });
    uploadObjectMock.mockImplementation(() => {
      queriesAtUpload.push(queries().length);
      return Promise.resolve("key");
    });

    await result;
    const streamId = await toCaptureStreamId({
      scopeId: SCOPE_ID,
      source: CaptureSource.AgentHooks,
      sourceKey: SESSION_ID,
    });
    const eventId = await toCaptureEventId({ streamId, seq: "seq-1" });
    const blobKey = toCaptureBlobKey({ scopeId: SCOPE_ID, streamId, eventId });
    expect(queriesAtUpload).toEqual([0]);
    expect(uploadObjectMock).toHaveBeenCalledWith({
      key: blobKey,
      body: new TextEncoder().encode('{"content":"x"}'),
      contentType: "application/json",
    });
    expect(queries().find(isEventInsert)?.values[0]).toMatchObject({
      id: eventId,
      blobKey,
      blobSha256: await toSha256Hex('{"content":"x"}'),
    });
  });

  test("a failed upload writes no row", async () => {
    uploadObjectMock.mockRejectedValue(new Error("storage down"));
    const { result, queries } = append({
      events: [eventOf("seq-1", FIRST_AT, "{}")],
    });

    await expect(result).rejects.toThrow("storage down");
    expect(queries()).toEqual([]);
  });

  test("a seq repeated within one batch is appended once", async () => {
    const { result, queries } = append({
      events: [eventOf("seq-1"), eventOf("seq-1", LATER_AT)],
    });

    await expect(result).resolves.toBe(1);
    expect(queries().find(isEventInsert)?.values).toHaveLength(1);
  });
});
