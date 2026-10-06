import { beforeEach, describe, expect, test, vi } from "vitest";
import { AssessmentActivitySignalSource } from "@/lib/enums/assessment-activity";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  CaptureEventKind,
  CaptureScopeKind,
  CaptureSource,
} from "@/lib/enums/capture";
import { ClaudeHookEventName, SnapshotBoundary } from "@/lib/enums/harness";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { harnessSnapshotUploadSchema } from "@/lib/schemas";
import { captureClaudeHookEvent } from "@/server/services/capture/capture-claude-hook-event";
import { captureSnapshotWindow } from "@/server/services/capture/capture-snapshot-window";
import { userPromptSubmitFixture } from "../harness/claude-hook-fixtures";

const { appendCaptureEventsMock, publishSignalMock } = vi.hoisted(() => ({
  appendCaptureEventsMock: vi.fn(),
  publishSignalMock: vi.fn(() => Promise.resolve()),
}));

vi.mock("@/server/services/capture/append-capture-events", () => ({
  appendCaptureEvents: appendCaptureEventsMock,
}));
vi.mock("@/server/assessment-activity-bus", () => ({
  publishAssessmentActivitySignal: publishSignalMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RECEIVED_AT = new Date("2026-10-02T12:00:00.000Z");

const HARNESS = {
  assessmentId: "assessment_1",
  scopeId: "scope_1",
  disclosureVersion: AssessmentDisclosureVersion.V8,
};

const WORKTREE_KEY = "f".repeat(64);

const SNAPSHOT_UPLOAD = harnessSnapshotUploadSchema.parse({
  event: JSON.stringify({
    hook_event_name: ClaudeHookEventName.Stop,
    session_id: "session-1",
    prompt_id: "prompt-1",
  }),
  patch: "",
  boundary: SnapshotBoundary.Stop,
  openedByBoundary: SnapshotBoundary.Prompt,
  openedBySessionId: "session-1",
  openedByHookKey: "prompt-1",
  tree: "b".repeat(40),
  prevTree: "a".repeat(40),
  headMoved: "0",
  patchTruncated: "0",
  worktreeKey: WORKTREE_KEY,
  worktreeRootName: "repo",
});

const COMMAND_UPLOAD = harnessSnapshotUploadSchema.parse({
  event: JSON.stringify({
    hook_event_name: ClaudeHookEventName.PostToolUse,
    session_id: "session-1",
    tool_use_id: "toolu_01BASH",
    tool_name: "Bash",
    tool_input: { command: "bun run codegen" },
  }),
  patch: "",
  boundary: SnapshotBoundary.ToolPost,
  openedByBoundary: SnapshotBoundary.ToolPre,
  openedBySessionId: "session-1",
  openedByHookKey: "toolu_01BASH",
  tree: "c".repeat(40),
  prevTree: "b".repeat(40),
  headMoved: "0",
  patchTruncated: "0",
  worktreeKey: WORKTREE_KEY,
  worktreeRootName: "repo",
});

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("captureClaudeHookEvent", () => {
  beforeEach(() => {
    appendCaptureEventsMock.mockReset().mockResolvedValue(1);
    publishSignalMock.mockClear();
  });

  test("appends the hook to its session's stream under the detected agent", async () => {
    await captureClaudeHookEvent({
      harness: HARNESS,
      event: userPromptSubmitFixture,
      provider: AgentProviderKind.ClaudeCode,
      receivedAt: RECEIVED_AT,
      blocked: false,
    });

    expect(appendCaptureEventsMock).toHaveBeenCalledWith({
      scopeId: "scope_1",
      scopeKind: CaptureScopeKind.Assessment,
      source: CaptureSource.AgentHooks,
      provider: AgentProviderKind.ClaudeCode,
      sourceKey: userPromptSubmitFixture.session_id,
      disclosureVersion: AssessmentDisclosureVersion.V8,
      events: [
        expect.objectContaining({
          kind: CaptureEventKind.HookUserPromptSubmit,
          receivedAt: RECEIVED_AT,
        }),
      ],
    });
  });

  test("a hook ingest would drop is not captured either", async () => {
    await captureClaudeHookEvent({
      harness: {
        ...HARNESS,
        disclosureVersion: AssessmentDisclosureVersion.V3,
      },
      event: { ...userPromptSubmitFixture, agent_id: "agent-1" },
      provider: AgentProviderKind.ClaudeCode,
      receivedAt: RECEIVED_AT,
      blocked: false,
    });

    expect(appendCaptureEventsMock).not.toHaveBeenCalled();
  });

  test("a stored hook announces a harness change", async () => {
    await captureClaudeHookEvent({
      harness: HARNESS,
      event: userPromptSubmitFixture,
      provider: AgentProviderKind.ClaudeCode,
      receivedAt: RECEIVED_AT,
      blocked: false,
    });

    expect(publishSignalMock).toHaveBeenCalledExactlyOnceWith({
      assessmentId: "assessment_1",
      source: AssessmentActivitySignalSource.Harness,
    });
  });

  test("a redelivered hook announces nothing", async () => {
    appendCaptureEventsMock.mockResolvedValue(0);
    await captureClaudeHookEvent({
      harness: HARNESS,
      event: userPromptSubmitFixture,
      provider: AgentProviderKind.ClaudeCode,
      receivedAt: RECEIVED_AT,
      blocked: false,
    });

    expect(publishSignalMock).not.toHaveBeenCalled();
  });

  test("a blocked hook announces nothing", async () => {
    await captureClaudeHookEvent({
      harness: HARNESS,
      event: userPromptSubmitFixture,
      provider: AgentProviderKind.ClaudeCode,
      receivedAt: RECEIVED_AT,
      blocked: true,
    });

    expect(appendCaptureEventsMock).toHaveBeenCalledOnce();
    expect(publishSignalMock).not.toHaveBeenCalled();
  });
});

describe("captureSnapshotWindow", () => {
  beforeEach(() => {
    appendCaptureEventsMock.mockReset().mockResolvedValue(1);
  });

  test("appends the window to its checkout's stream, owned by no one agent", async () => {
    await captureSnapshotWindow({
      harness: HARNESS,
      upload: SNAPSHOT_UPLOAD,
      provider: AgentProviderKind.ClaudeCode,
      receivedAt: RECEIVED_AT,
    });

    expect(appendCaptureEventsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        source: CaptureSource.WorkingTreeSnapshot,
        provider: null,
        sourceKey: WORKTREE_KEY,
        events: [
          expect.objectContaining({
            kind: CaptureEventKind.SnapshotWindow,
            payload: expect.objectContaining({
              provider: AgentProviderKind.ClaudeCode,
            }),
          }),
        ],
      }),
    );
  });

  test("a command's window is dropped for a candidate not told their commands are diffed", async () => {
    await captureSnapshotWindow({
      harness: HARNESS,
      upload: COMMAND_UPLOAD,
      provider: AgentProviderKind.ClaudeCode,
      receivedAt: RECEIVED_AT,
    });
    expect(appendCaptureEventsMock).not.toHaveBeenCalled();
  });

  test("a command's window is kept for a candidate told their commands are diffed", async () => {
    await captureSnapshotWindow({
      harness: {
        ...HARNESS,
        disclosureVersion: AssessmentDisclosureVersion.V9,
      },
      upload: COMMAND_UPLOAD,
      provider: AgentProviderKind.ClaudeCode,
      receivedAt: RECEIVED_AT,
    });
    expect(appendCaptureEventsMock).toHaveBeenCalledOnce();
  });
});
