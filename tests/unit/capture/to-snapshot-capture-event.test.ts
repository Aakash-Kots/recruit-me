import { describe, expect, test } from "vitest";
import { CAPTURE_SNAPSHOT_PAYLOAD_VERSION } from "@/lib/constants/capture";
import { CaptureEventKind } from "@/lib/enums/capture";
import { ClaudeHookEventName, SnapshotBoundary } from "@/lib/enums/harness";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { toSnapshotCaptureEvent } from "@/lib/helpers/capture/to-snapshot-capture-event";
import {
  type HarnessSnapshotUpload,
  harnessSnapshotUploadSchema,
  type SnapshotManifestFile,
  type SnapshotWindowPayload,
  snapshotWindowPayloadSchema,
} from "@/lib/schemas";
import type { CaptureEventInput } from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UploadOverrides = {
  event?: Record<string, unknown>;
  files?: SnapshotManifestFile[];
  boundary?: SnapshotBoundary;
  openedByBoundary?: SnapshotBoundary;
  prevTree?: string;
  tree?: string;
  headMoved?: boolean;
  filesTruncated?: boolean;
  isManifestCut?: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RECEIVED_AT = new Date("2026-10-02T12:00:00.000Z");

const TREE_A = "a".repeat(40);

const TREE_B = "b".repeat(40);

const TREE_C = "c".repeat(40);

const WORKTREE_KEY = "f".repeat(64);

const PROMPT_EVENT = {
  hook_event_name: ClaudeHookEventName.UserPromptSubmit,
  session_id: "session-1",
  cwd: "/home/candidate/repo",
  prompt_id: "prompt-1",
  prompt: "fix the bug",
};

const APP_FILE: SnapshotManifestFile = {
  path: "src/app.ts",
  previousPath: null,
  beforeSha: "1".repeat(40),
  afterSha: "2".repeat(40),
};

const RENAMED_FILE: SnapshotManifestFile = {
  path: "new.ts",
  previousPath: "old.ts",
  beforeSha: "3".repeat(40),
  afterSha: "4".repeat(40),
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toUpload({
  event = PROMPT_EVENT,
  boundary = SnapshotBoundary.Prompt,
  openedByBoundary = SnapshotBoundary.Prompt,
  prevTree = TREE_A,
  tree = TREE_B,
  headMoved = false,
  filesTruncated = false,
}: UploadOverrides = {}): HarnessSnapshotUpload {
  return harnessSnapshotUploadSchema.parse({
    event: JSON.stringify(event),
    boundary,
    openedByBoundary,
    openedBySessionId: "session-1",
    openedByHookKey: "prompt-0",
    tree,
    prevTree,
    headMoved: headMoved ? "1" : "0",
    filesTruncated: filesTruncated ? "1" : "0",
    worktreeKey: WORKTREE_KEY,
    worktreeRootName: "repo",
  });
}

function capture(overrides: UploadOverrides = {}): CaptureEventInput {
  return toSnapshotCaptureEvent({
    upload: toUpload(overrides),
    manifest: {
      files: overrides.files ?? [APP_FILE],
      isTruncated: overrides.isManifestCut ?? false,
    },
    provider: AgentProviderKind.ClaudeCode,
    receivedAt: RECEIVED_AT,
  });
}

function asSnapshotPayload(captured: CaptureEventInput): SnapshotWindowPayload {
  return snapshotWindowPayloadSchema.parse(captured.payload);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toSnapshotCaptureEvent", () => {
  test("keys the window on boundary, session, hook and trees", () => {
    const captured = capture();

    expect(captured).toMatchObject({
      seq: `prompt:session-1:prompt-1:${TREE_A}..${TREE_B}`,
      kind: CaptureEventKind.SnapshotWindow,
      payloadVersion: CAPTURE_SNAPSHOT_PAYLOAD_VERSION,
      occurredAt: RECEIVED_AT,
    });
  });

  test("two sessions' windows over the same trees get distinct seqs", () => {
    const { prompt_id: _promptId, ...unprompted } = PROMPT_EVENT;
    const first = capture({ event: unprompted });
    const second = capture({
      event: { ...unprompted, session_id: "session-2" },
    });

    expect(first.seq).toBe(`prompt:session-1::${TREE_A}..${TREE_B}`);
    expect(first.seq).not.toBe(second.seq);
  });

  test("two tools under one prompt over the same trees get distinct seqs", () => {
    const toolEvent = {
      ...PROMPT_EVENT,
      hook_event_name: ClaudeHookEventName.PostToolUse,
      tool_name: "Bash",
      tool_input: { command: "true" },
    };
    const first = capture({ event: { ...toolEvent, tool_use_id: "toolu_1" } });
    const second = capture({ event: { ...toolEvent, tool_use_id: "toolu_2" } });

    expect(first.seq).toContain(":toolu_1:");
    expect(first.seq).not.toBe(second.seq);
  });

  test("a Stop that fires again under one prompt with new trees gets a new seq", () => {
    const stopEvent = {
      hook_event_name: ClaudeHookEventName.Stop,
      session_id: "session-1",
      prompt_id: "prompt-1",
    };
    const first = capture({
      event: stopEvent,
      boundary: SnapshotBoundary.Stop,
    });
    const second = capture({
      event: stopEvent,
      boundary: SnapshotBoundary.Stop,
      prevTree: TREE_B,
      tree: TREE_C,
    });

    expect(first.seq).not.toBe(second.seq);
  });

  test("keeps the firing hook's identity and the provider, omitting absent fields", () => {
    const payload = asSnapshotPayload(capture());

    expect(payload.provider).toBe(AgentProviderKind.ClaudeCode);
    expect(payload.worktreeKey).toBe(WORKTREE_KEY);
    expect(payload.hook).toEqual({
      hook_event_name: ClaudeHookEventName.UserPromptSubmit,
      session_id: "session-1",
      prompt_id: "prompt-1",
      cwd: "/home/candidate/repo",
    });
    expect(JSON.stringify(payload)).not.toContain("fix the bug");
  });

  test("names the observation the window opened at, or none on a checkout's first", () => {
    expect(asSnapshotPayload(capture()).openedBy).toEqual({
      boundary: SnapshotBoundary.Prompt,
      sessionId: "session-1",
      hookKey: "prompt-0",
    });
    expect(
      asSnapshotPayload(capture({ openedByBoundary: SnapshotBoundary.None }))
        .openedBy,
    ).toBeNull();
  });

  test("names each changed file's versions and keeps no bodies", () => {
    const captured = capture({ files: [APP_FILE, RENAMED_FILE] });

    expect(asSnapshotPayload(captured)).toMatchObject({
      files: [APP_FILE, RENAMED_FILE],
      filesTruncated: false,
    });
    expect(captured.bodies).toEqual({});
  });

  test("a manifest cut by the script or by the parser is truncated", () => {
    expect(
      asSnapshotPayload(capture({ filesTruncated: true })).filesTruncated,
    ).toBe(true);
    expect(
      asSnapshotPayload(capture({ isManifestCut: true })).filesTruncated,
    ).toBe(true);
  });

  test("a window across a moved HEAD keeps the flag and names no files", () => {
    const payload = asSnapshotPayload(capture({ headMoved: true, files: [] }));

    expect(payload.headMoved).toBe(true);
    expect(payload.files).toEqual([]);
  });
});
