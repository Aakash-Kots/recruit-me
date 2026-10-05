import { describe, expect, test, vi } from "vitest";
import {
  CaptureBodyField,
  CaptureEventKind,
  CaptureScopeKind,
} from "@/lib/enums/capture";
import { CaptureBodyMissingError } from "@/lib/errors/capture";
import type { LoadedScopeProjection } from "@/lib/types/capture";
import { loadScopeProjectionInput } from "@/server/services/capture/load-scope-projection-input";
import {
  createRecordingDatabase,
  RecordedOperation,
  type RecordedQuery,
  type RecordingDatabase,
  toWhereSql,
  withRecordedTransaction,
} from "../_recording-database";

vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));

vi.mock("@/server/storage", () => ({}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StoredBody = {
  sha256: string;
  content: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SCOPE_ID = "2b0c4f5e-8d7a-4a1b-9c3e-5f6a7b8c9d0e";
const SCOPE_STARTED_AT = new Date("2026-10-04T10:00:00.000Z");
const WORK_STARTED_AT = new Date("2026-10-04T10:00:30.000Z");

const PROMPT_SHA256 = "a".repeat(64);

const PROMPT_EVENT = {
  id: "event-1",
  streamId: "stream-1",
  seq: 1,
  kind: CaptureEventKind.HookUserPromptSubmit,
  payload: {},
  bodyRefs: { [CaptureBodyField.Prompt]: PROMPT_SHA256 },
  occurredAt: new Date("2026-10-04T10:00:00.000Z"),
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function createScopeDatabase(bodies: readonly StoredBody[]): RecordingDatabase {
  return createRecordingDatabase((query: RecordedQuery) => {
    if (query.operation !== RecordedOperation.Select) return [];
    switch (query.table) {
      case "capture_scope":
        return [
          {
            assessmentId: "assessment-1",
            followUpId: null,
            startedAt: SCOPE_STARTED_AT,
            endedAt: null,
            assessmentStartedAt: WORK_STARTED_AT,
          },
        ];
      case "capture_event":
        return [PROMPT_EVENT];
      case "capture_body":
        return [...bodies];
      default:
        return [];
    }
  });
}

function loadWithBodies(
  bodies: readonly StoredBody[],
): Promise<LoadedScopeProjection | null> {
  return loadScopeProjectionInput({
    scopeId: SCOPE_ID,
    database: withRecordedTransaction(createScopeDatabase(bodies).database),
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("loadScopeProjectionInput", () => {
  test("the bodies its events name ride on the input by sha256", async () => {
    const loaded = await loadWithBodies([
      { sha256: PROMPT_SHA256, content: "add a rate limit" },
    ]);

    expect(loaded?.input.scope).toEqual({
      id: SCOPE_ID,
      kind: CaptureScopeKind.Assessment,
      startedAt: SCOPE_STARTED_AT,
      workStartedAt: WORK_STARTED_AT,
      endedAt: null,
    });
    expect(loaded?.input.bodies).toEqual(
      new Map([[PROMPT_SHA256, "add a rate limit"]]),
    );
  });

  test("only live annotations are read, so a projection never deletes a frozen one", async () => {
    const recording = createScopeDatabase([
      { sha256: PROMPT_SHA256, content: "add a rate limit" },
    ]);
    await loadScopeProjectionInput({
      scopeId: SCOPE_ID,
      database: withRecordedTransaction(recording.database),
    });

    const annotationSelect = recording
      .queries()
      .find(({ table }) => table === "capture_annotation");
    expect(annotationSelect && toWhereSql(annotationSelect)).toContain(
      '"session_record_id" is null',
    );
  });

  test("an event naming a body the scope lacks throws", async () => {
    await expect(loadWithBodies([])).rejects.toBeInstanceOf(
      CaptureBodyMissingError,
    );
  });
});
