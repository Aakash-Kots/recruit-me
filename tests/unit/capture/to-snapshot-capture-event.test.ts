import { describe, expect, test } from "vitest";
import { CAPTURE_SNAPSHOT_PAYLOAD_VERSION } from "@/lib/constants/capture";
import { CaptureBodyField, CaptureEventKind } from "@/lib/enums/capture";
import { ClaudeHookEventName, SnapshotBoundary } from "@/lib/enums/harness";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { toSnapshotCaptureEvent } from "@/lib/helpers/capture/to-snapshot-capture-event";
import {
  type HarnessSnapshotUpload,
  harnessSnapshotUploadSchema,
  type SnapshotWindowPayload,
  snapshotWindowPayloadSchema,
} from "@/lib/schemas";
import type { CaptureEventInput } from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UploadOverrides = {
  event?: Record<string, unknown>;
  patch?: string;
  boundary?: SnapshotBoundary;
  prevTree?: string;
  tree?: string;
  headMoved?: boolean;
  patchTruncated?: boolean;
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

const APP_DIFF = [
  "diff --git a/src/app.ts b/src/app.ts",
  "index 1111111..2222222 100644",
  "--- a/src/app.ts",
  "+++ b/src/app.ts",
  "@@ -1,2 +1,2 @@",
  "-export const one = 1;",
  "+export const one = 11;",
  " export const two = 2;",
  "",
].join("\n");

const RENAME_DIFF = [
  "diff --git a/old.ts b/new.ts",
  "similarity index 80%",
  "rename from old.ts",
  "rename to new.ts",
  "index 3333333..4444444 100644",
  "--- a/old.ts",
  "+++ b/new.ts",
  "@@ -1 +1 @@",
  "-a",
  "+b",
  "",
].join("\n");

const BINARY_DIFF = [
  "diff --git a/logo.png b/logo.png",
  "index 5555555..6666666 100644",
  "Binary files a/logo.png and b/logo.png differ",
  "",
].join("\n");

const SECRET_FILE_DIFF = [
  "diff --git a/config/.env.local b/config/.env.local",
  "new file mode 100644",
  "index 0000000..7777777",
  "--- /dev/null",
  "+++ b/config/.env.local",
  "@@ -0,0 +1 @@",
  "+API_KEY=hunter2",
  "",
].join("\n");

const TOKEN_DIFF = [
  "diff --git a/deploy.sh b/deploy.sh",
  "new file mode 100644",
  "index 0000000..8888888",
  "--- /dev/null",
  "+++ b/deploy.sh",
  "@@ -0,0 +1 @@",
  `+export GH=ghp_${"a".repeat(36)}`,
  "",
].join("\n");

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toUpload({
  event = PROMPT_EVENT,
  patch = APP_DIFF,
  boundary = SnapshotBoundary.Prompt,
  prevTree = TREE_A,
  tree = TREE_B,
  headMoved = false,
  patchTruncated = false,
}: UploadOverrides = {}): HarnessSnapshotUpload {
  return harnessSnapshotUploadSchema.parse({
    event: JSON.stringify(event),
    patch,
    boundary,
    prevBoundary: SnapshotBoundary.Prompt,
    tree,
    prevTree,
    headMoved: headMoved ? "1" : "0",
    patchTruncated: patchTruncated ? "1" : "0",
    worktreeKey: WORKTREE_KEY,
    worktreeRootName: "repo",
  });
}

function capture(overrides: UploadOverrides = {}): CaptureEventInput {
  return toSnapshotCaptureEvent({
    upload: toUpload(overrides),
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

  test("drops a credential file and redacts a secret in a hunk", () => {
    const captured = capture({ patch: `${SECRET_FILE_DIFF}${TOKEN_DIFF}` });

    const patch = captured.bodies[CaptureBodyField.SnapshotPatch];
    expect(patch).not.toContain(".env.local");
    expect(patch).not.toContain("hunter2");
    expect(patch).toContain("+export GH=[redacted]");
  });

  test("keeps rename, similarity, index and binary headers as git wrote them", () => {
    const patch = `${APP_DIFF}${RENAME_DIFF}${BINARY_DIFF}`;

    expect(capture({ patch }).bodies[CaptureBodyField.SnapshotPatch]).toBe(
      patch,
    );
  });

  test("drops the file a truncated patch was cut inside", () => {
    const cutRename = RENAME_DIFF.slice(0, RENAME_DIFF.indexOf("-a"));
    const captured = capture({
      patch: `${APP_DIFF}${cutRename}`,
      patchTruncated: true,
    });

    expect(captured.bodies[CaptureBodyField.SnapshotPatch]).toBe(APP_DIFF);
    expect(asSnapshotPayload(captured).patchTruncated).toBe(true);
  });

  test("an empty or all-credential patch keeps no body", () => {
    expect(capture({ patch: "" }).bodies).toEqual({});
    expect(capture({ patch: SECRET_FILE_DIFF }).bodies).toEqual({});
    expect(asSnapshotPayload(capture({ patch: "" })).patchParseFailed).toBe(
      false,
    );
  });

  test("a patch that will not parse keeps no body and says so", () => {
    const captured = capture({ patch: "not a diff at all\n" });

    expect(captured.bodies).toEqual({});
    expect(asSnapshotPayload(captured).patchParseFailed).toBe(true);
  });

  test("a window across a moved HEAD keeps its patch", () => {
    const captured = capture({ headMoved: true });

    expect(captured.bodies[CaptureBodyField.SnapshotPatch]).toBe(APP_DIFF);
    expect(asSnapshotPayload(captured).headMoved).toBe(true);
  });
});
