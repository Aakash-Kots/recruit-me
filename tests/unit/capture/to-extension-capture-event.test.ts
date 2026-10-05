import { describe, expect, test } from "vitest";
import { CAPTURE_EXTENSION_PAYLOAD_VERSION } from "@/lib/constants/capture";
import { WORKBENCH_REDACTED_SECRET } from "@/lib/constants/workbench";
import { CaptureEventKind } from "@/lib/enums/capture";
import { AssessmentSessionEventKind } from "@/lib/enums/workbench";
import { toExtensionCaptureEvent } from "@/lib/helpers/capture/to-extension-capture-event";
import type { HarnessExtensionEvent } from "@/lib/schemas";
import type { CaptureEventInput } from "@/lib/types/capture";
import {
  extensionDiffFileViewedFixture,
  extensionDiffPanelDwellFixture,
  extensionFileSavedFixture,
  extensionIdleEndedFixture,
  extensionIdleStartedFixture,
  extensionTerminalCommandFixture,
} from "./extension-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SCOPE_STARTED_AT = new Date("2026-10-04T09:00:00.000Z");
const RECEIVED_AT = new Date("2026-10-04T10:00:05.000Z");

const SECRET = `sk-ant-${"A".repeat(30)}`;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function capture(event: HarnessExtensionEvent): CaptureEventInput {
  return toExtensionCaptureEvent({
    event,
    sentAt: RECEIVED_AT,
    receivedAt: RECEIVED_AT,
    scopeStartedAt: SCOPE_STARTED_AT,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toExtensionCaptureEvent", () => {
  test.each([
    [CaptureEventKind.EditorFileSaved, extensionFileSavedFixture],
    [CaptureEventKind.EditorTerminalCommand, extensionTerminalCommandFixture],
    [CaptureEventKind.EditorIdleStarted, extensionIdleStartedFixture],
    [CaptureEventKind.EditorIdleEnded, extensionIdleEndedFixture],
    [CaptureEventKind.EditorDiffPanelDwell, extensionDiffPanelDwellFixture],
    [CaptureEventKind.EditorDiffFileViewed, extensionDiffFileViewedFixture],
  ])("%s keeps the extension's payload", (kind, event) => {
    const input = capture(event);
    expect(input.kind).toBe(kind);
    expect(input.payload).toEqual({ kind, ...event.payload });
  });

  test("the client event id is the seq, and nothing rides as a body", () => {
    const input = capture(extensionFileSavedFixture);
    expect(input.seq).toBe(extensionFileSavedFixture.clientEventId);
    expect(input.payloadVersion).toBe(CAPTURE_EXTENSION_PAYLOAD_VERSION);
    expect(input.bodies).toEqual({});
  });

  test("the worktree and agent session never reach the payload", () => {
    const { payload } = capture(extensionFileSavedFixture);
    expect(payload).not.toHaveProperty("worktreeId");
    expect(payload).not.toHaveProperty("agentSessionId");
  });

  test("a terminal command's secrets are redacted", () => {
    const { payload } = capture({
      clientEventId: extensionTerminalCommandFixture.clientEventId,
      occurredAt: extensionTerminalCommandFixture.occurredAt,
      kind: AssessmentSessionEventKind.TerminalCommandExecuted,
      worktreeId: "f".repeat(64),
      agentSessionId: null,
      payload: {
        command: `ANTHROPIC_API_KEY=${SECRET} bun run eval`,
        commandTruncated: false,
        exitCode: 0,
        durationMs: 1_000,
      },
    });
    expect(payload).toMatchObject({
      command: expect.stringContaining(WORKBENCH_REDACTED_SECRET),
    });
    expect(JSON.stringify(payload)).not.toContain(SECRET);
  });

  test("an emitter clock 30s fast is moved back onto the server's", () => {
    const input = toExtensionCaptureEvent({
      event: extensionFileSavedFixture,
      sentAt: new Date("2026-10-04T10:00:35.000Z"),
      receivedAt: RECEIVED_AT,
      scopeStartedAt: SCOPE_STARTED_AT,
    });
    expect(input.emitterOccurredAt).toEqual(
      new Date(extensionFileSavedFixture.occurredAt),
    );
    expect(input.occurredAt).toEqual(new Date("2026-10-04T09:59:30.000Z"));
  });
});
