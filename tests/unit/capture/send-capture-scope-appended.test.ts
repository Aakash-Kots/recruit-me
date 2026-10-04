import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { CaptureScopeKind } from "@/lib/enums/capture";
import { INNGEST_EVENT_CAPTURE_SCOPE_APPENDED } from "@/lib/constants/inngest-events";
import { sendAttemptCaptureScopeAppended } from "@/server/services/capture/send-attempt-capture-scope-appended";
import { sendCaptureScopeAppended } from "@/server/services/capture/send-capture-scope-appended";
import {
  createRecordingDatabase,
  type RecordedQuery,
  toWhereParams,
} from "../_recording-database";

const { sendMock } = vi.hoisted(() => ({ sendMock: vi.fn() }));

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock("@/server/inngest", () => ({ inngest: { send: sendMock } }));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SCOPE_ID = "scope_1";
const ASSESSMENT_ID = "asm_1";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function sendForAttempt(
  scopeKind: CaptureScopeKind,
  scopes: readonly Record<string, unknown>[],
) {
  const recording = createRecordingDatabase(() => [...scopes]);
  const result = sendAttemptCaptureScopeAppended({
    assessmentId: ASSESSMENT_ID,
    scopeKind,
    database: recording.database,
  });
  return { result, queries: recording.queries };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("sendCaptureScopeAppended", () => {
  beforeEach(() => {
    sendMock.mockReset().mockResolvedValue({ ids: ["evt_1"] });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("enqueues the scope's projection with no send id", async () => {
    await sendCaptureScopeAppended({ scopeId: SCOPE_ID });

    expect(sendMock).toHaveBeenCalledExactlyOnceWith({
      name: INNGEST_EVENT_CAPTURE_SCOPE_APPENDED,
      data: { scopeId: SCOPE_ID },
    });
  });

  test("swallows a failed send", async () => {
    sendMock.mockRejectedValue(new Error("inngest unreachable"));

    await expect(
      sendCaptureScopeAppended({ scopeId: SCOPE_ID }),
    ).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledOnce();
  });
});

describe("sendAttemptCaptureScopeAppended", () => {
  beforeEach(() => {
    sendMock.mockReset().mockResolvedValue({ ids: ["evt_1"] });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("finds a work session's scope by its attempt", async () => {
    const { result, queries } = sendForAttempt(CaptureScopeKind.Assessment, [
      { id: SCOPE_ID },
    ]);

    await result;
    const [lookup] = queries();
    expect(lookup).toMatchObject({ table: "capture_scope" });
    expect(toWhereParams(lookup as RecordedQuery)).toEqual([ASSESSMENT_ID]);
    expect(sendMock).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ data: { scopeId: SCOPE_ID } }),
    );
  });

  test("finds a follow-up's scope through the attempt's follow-up", async () => {
    const { result } = sendForAttempt(CaptureScopeKind.FollowUp, [
      { id: SCOPE_ID },
    ]);

    await result;
    expect(sendMock).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ data: { scopeId: SCOPE_ID } }),
    );
  });

  test("an attempt with no scope enqueues nothing", async () => {
    const { result } = sendForAttempt(CaptureScopeKind.Assessment, []);

    await result;
    expect(sendMock).not.toHaveBeenCalled();
  });

  test("a failed lookup is logged, never thrown", async () => {
    const recording = createRecordingDatabase(() => {
      throw new Error("connection reset");
    });

    await expect(
      sendAttemptCaptureScopeAppended({
        assessmentId: ASSESSMENT_ID,
        scopeKind: CaptureScopeKind.Assessment,
        database: recording.database,
      }),
    ).resolves.toBeUndefined();
    expect(sendMock).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledOnce();
  });
});
