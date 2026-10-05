import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  CaptureEventKind,
  CaptureScopeKind,
  CaptureSource,
} from "@/lib/enums/capture";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import type { HarnessTelemetryBatch } from "@/lib/schemas";
import type { CaptureEventInput } from "@/lib/types/capture";
import { captureExtensionBatch } from "@/server/services/capture/capture-extension-batch";
import {
  extensionFileSavedFixture,
  extensionIdleStartedFixture,
  extensionTerminalCommandFixture,
} from "./extension-fixtures";

const { appendCaptureEventsMock } = vi.hoisted(() => ({
  appendCaptureEventsMock: vi.fn(),
}));

vi.mock("@/server/services/capture/append-capture-events", () => ({
  appendCaptureEvents: appendCaptureEventsMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RECEIVED_AT = new Date("2026-10-04T10:00:05.000Z");

const HARNESS = {
  scopeId: "scope_1",
  disclosureVersion: AssessmentDisclosureVersion.V9,
  scopeStartedAt: new Date("2026-10-04T09:00:00.000Z"),
};

// A kind the extension sends that capture never keeps.
const HEARTBEAT_EVENT = {
  clientEventId: "0b5f8a3e-1c2d-4e6f-8a9b-0c1d2e3f4a07",
  occurredAt: "2026-10-04T10:00:00.000Z",
  kind: AssessmentSessionEventKind.WorkbenchHeartbeat,
  worktreeId: null,
  agentSessionId: null,
  payload: {},
};

const MALFORMED_SAVE = {
  ...extensionFileSavedFixture,
  payload: { path: "src/queue.ts" },
};

const BATCH: HarnessTelemetryBatch = {
  sentAt: "2026-10-04T10:00:05.000Z",
  events: [
    extensionFileSavedFixture,
    extensionTerminalCommandFixture,
    extensionIdleStartedFixture,
    HEARTBEAT_EVENT,
    MALFORMED_SAVE,
  ],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function appendedEvents(): CaptureEventInput[] {
  return appendCaptureEventsMock.mock.calls.flatMap(
    ([input]) => input.events as CaptureEventInput[],
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("captureExtensionBatch", () => {
  beforeEach(() => {
    appendCaptureEventsMock.mockReset();
    appendCaptureEventsMock.mockImplementation(
      async (input) => input.events.length,
    );
  });

  test("a V9 batch appends its kept kinds to the scope's one extension stream", async () => {
    const result = await captureExtensionBatch({
      harness: HARNESS,
      batch: BATCH,
      receivedAt: RECEIVED_AT,
    });
    expect(result).toEqual({
      acceptedCount: 3,
      duplicateCount: 0,
      rejectedCount: 2,
    });
    expect(appendCaptureEventsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        scopeId: HARNESS.scopeId,
        scopeKind: CaptureScopeKind.Assessment,
        source: CaptureSource.EditorExtension,
        provider: null,
        sourceKey: null,
        disclosureVersion: AssessmentDisclosureVersion.V9,
      }),
    );
    expect(appendedEvents().map(({ kind }) => kind)).toEqual([
      CaptureEventKind.EditorFileSaved,
      CaptureEventKind.EditorTerminalCommand,
      CaptureEventKind.EditorIdleStarted,
    ]);
  });

  test("a re-sent batch counts what was already stored as duplicates", async () => {
    appendCaptureEventsMock.mockResolvedValue(1);
    const result = await captureExtensionBatch({
      harness: HARNESS,
      batch: BATCH,
      receivedAt: RECEIVED_AT,
    });
    expect(result).toEqual({
      acceptedCount: 1,
      duplicateCount: 2,
      rejectedCount: 2,
    });
  });

  test("a V8 batch is answered all rejected and stores nothing", async () => {
    const result = await captureExtensionBatch({
      harness: { ...HARNESS, disclosureVersion: AssessmentDisclosureVersion.V8 },
      batch: BATCH,
      receivedAt: RECEIVED_AT,
    });
    expect(result).toEqual({
      acceptedCount: 0,
      duplicateCount: 0,
      rejectedCount: BATCH.events.length,
    });
    expect(appendCaptureEventsMock).not.toHaveBeenCalled();
  });
});
