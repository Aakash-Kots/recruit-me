import { beforeEach, describe, expect, test, vi } from "vitest";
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

const { appendCaptureEventsMock } = vi.hoisted(() => ({
  appendCaptureEventsMock: vi.fn(),
}));

vi.mock("@/server/services/capture/append-capture-events", () => ({
  appendCaptureEvents: appendCaptureEventsMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RECEIVED_AT = new Date("2026-10-02T12:00:00.000Z");

const HARNESS = {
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
  prevBoundary: SnapshotBoundary.Prompt,
  tree: "b".repeat(40),
  prevTree: "a".repeat(40),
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
});
