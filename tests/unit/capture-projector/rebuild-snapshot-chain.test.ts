import { describe, expect, test } from "vitest";
import { ClaudeHookEventName, SnapshotBoundary } from "@/lib/enums/harness";
import { rebuildSnapshotChain } from "@/lib/helpers/capture-projector/rebuild-snapshot-chain";
import type { ClaudeHookEvent } from "@/lib/schemas";
import type { SnapshotWindow } from "@/lib/types/capture";
import {
  stopFixture,
  userPromptSubmitFixture,
} from "../harness/claude-hook-fixtures";
import {
  atOffset,
  type HookStep,
  projectHooks,
  type SnapshotStep,
  TEST_SCOPE_ID,
  toCapturedSnapshots,
} from "./_capture-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WindowTiming = {
  at: Date;
  startedAt: Date | null;
};

type BashHookInput = {
  hookEventName: ClaudeHookEventName;
  toolUseId: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const TREE_A = "a".repeat(40);
const TREE_B = "b".repeat(40);
const TREE_C = "c".repeat(40);
const TREE_D = "d".repeat(40);

const SESSION_ID = userPromptSubmitFixture.session_id;
const PROMPT_ID = "prompt_01H8XABCDEF";
const OTHER_SESSION_ID = "0d4c1f8e-7b6a-4e3d-9c2b-1a0f9e8d7c6b";

const FIRST_BASH_ID = "toolu_01BASHFIRST";
const SECOND_BASH_ID = "toolu_01BASHSECOND";

// Long enough that a command's span starts well before its Post.
const BASH_DURATION_MS = 2_000;

// The upload trails its hook, so a paired window takes the hook's time instead.
const UPLOAD_LAG_MS = 2_000;

const OTHER_PROMPT: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.UserPromptSubmit,
  session_id: OTHER_SESSION_ID,
  cwd: "/home/candidate/assessment-clone",
  prompt_id: "prompt_other",
  prompt: "tidy the readme",
};

const OTHER_STOP: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.Stop,
  session_id: OTHER_SESSION_ID,
  cwd: "/home/candidate/assessment-clone",
  prompt_id: "prompt_other",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function rebuild(
  hooks: readonly HookStep[],
  steps: readonly SnapshotStep[],
): Promise<SnapshotWindow[]> {
  const { snapshots } = await toCapturedSnapshots(steps);
  const { events, spans } = await projectHooks(hooks);
  return rebuildSnapshotChain({
    scopeId: TEST_SCOPE_ID,
    snapshots,
    hookEvents: events,
    spans,
  });
}

function bashHook({
  hookEventName,
  toolUseId,
}: BashHookInput): ClaudeHookEvent {
  const call = {
    session_id: SESSION_ID,
    cwd: "/home/candidate/assessment-clone",
    prompt_id: PROMPT_ID,
    tool_name: "Bash",
    tool_input: { command: "bun run build" },
    tool_use_id: toolUseId,
  };
  return hookEventName === ClaudeHookEventName.PreToolUse
    ? { ...call, hook_event_name: ClaudeHookEventName.PreToolUse }
    : {
        ...call,
        hook_event_name: ClaudeHookEventName.PostToolUse,
        tool_response: { stdout: "", stderr: "", interrupted: false },
        duration_ms: BASH_DURATION_MS,
      };
}

function toTimings(windows: readonly SnapshotWindow[]): WindowTiming[] {
  return windows.map(({ at, startedAt }) => ({ at, startedAt }));
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("rebuildSnapshotChain", () => {
  test("a window is timed by its hook and opens where the last one closed", async () => {
    const windows = await rebuild(
      [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: stopFixture, atMs: 10_000 },
      ],
      [
        {
          hook: userPromptSubmitFixture,
          boundary: SnapshotBoundary.Prompt,
          tree: TREE_A,
          atMs: UPLOAD_LAG_MS,
        },
        {
          hook: stopFixture,
          boundary: SnapshotBoundary.Stop,
          openedBy: {
            boundary: SnapshotBoundary.Prompt,
            sessionId: SESSION_ID,
            hookKey: PROMPT_ID,
          },
          prevTree: TREE_A,
          tree: TREE_B,
          atMs: 10_000 + UPLOAD_LAG_MS,
        },
      ],
    );
    expect(toTimings(windows)).toEqual([
      { at: atOffset(0), startedAt: null },
      { at: atOffset(10_000), startedAt: atOffset(0) },
    ]);
  });

  test("a window whose hook never landed keeps its own upload time", async () => {
    const windows = await rebuild(
      [{ event: userPromptSubmitFixture, atMs: 0 }],
      [
        {
          hook: userPromptSubmitFixture,
          boundary: SnapshotBoundary.Prompt,
          tree: TREE_A,
          atMs: UPLOAD_LAG_MS,
        },
        {
          hook: stopFixture,
          boundary: SnapshotBoundary.Stop,
          prevTree: TREE_A,
          tree: TREE_B,
          atMs: 10_000 + UPLOAD_LAG_MS,
        },
      ],
    );
    expect(windows.map(({ at }) => at)).toEqual([
      atOffset(0),
      atOffset(10_000 + UPLOAD_LAG_MS),
    ]);
  });

  test("a window pairs with a prompt the route refused", async () => {
    const windows = await rebuild(
      [{ event: userPromptSubmitFixture, atMs: 0, blocked: true }],
      [
        {
          hook: userPromptSubmitFixture,
          boundary: SnapshotBoundary.Prompt,
          tree: TREE_A,
          atMs: UPLOAD_LAG_MS,
        },
      ],
    );
    expect(windows.map(({ at }) => at)).toEqual([atOffset(0)]);
  });

  test("two sessions' windows in one checkout form one chain in hook order", async () => {
    const windows = await rebuild(
      [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: OTHER_PROMPT, atMs: 5_000 },
        { event: stopFixture, atMs: 10_000 },
        { event: OTHER_STOP, atMs: 15_000 },
      ],
      [
        // Uploaded out of order: the second session's lands first.
        {
          hook: OTHER_PROMPT,
          boundary: SnapshotBoundary.Prompt,
          prevTree: TREE_A,
          tree: TREE_B,
          atMs: 5_000 + UPLOAD_LAG_MS,
        },
        {
          hook: userPromptSubmitFixture,
          boundary: SnapshotBoundary.Prompt,
          tree: TREE_A,
          atMs: 8_000,
        },
        {
          hook: OTHER_STOP,
          boundary: SnapshotBoundary.Stop,
          prevTree: TREE_C,
          tree: TREE_D,
          atMs: 15_000 + UPLOAD_LAG_MS,
        },
        {
          hook: stopFixture,
          boundary: SnapshotBoundary.Stop,
          prevTree: TREE_B,
          tree: TREE_C,
          atMs: 10_000 + UPLOAD_LAG_MS,
        },
      ],
    );
    expect(new Set(windows.map(({ streamId }) => streamId)).size).toBe(1);
    expect(windows.map(({ payload }) => payload.tree)).toEqual([
      TREE_A,
      TREE_B,
      TREE_C,
      TREE_D,
    ]);
    expect(toTimings(windows)).toEqual([
      { at: atOffset(0), startedAt: null },
      { at: atOffset(5_000), startedAt: atOffset(0) },
      { at: atOffset(10_000), startedAt: atOffset(5_000) },
      { at: atOffset(15_000), startedAt: atOffset(10_000) },
    ]);
  });

  test("after a missing window the next opens at the last known one", async () => {
    const windows = await rebuild(
      [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: stopFixture, atMs: 10_000 },
      ],
      [
        {
          hook: userPromptSubmitFixture,
          boundary: SnapshotBoundary.Prompt,
          tree: TREE_A,
          atMs: UPLOAD_LAG_MS,
        },
        // The TREE_A..TREE_B window never arrived.
        {
          hook: stopFixture,
          boundary: SnapshotBoundary.Stop,
          prevTree: TREE_B,
          tree: TREE_C,
          atMs: 10_000 + UPLOAD_LAG_MS,
        },
      ],
    );
    expect(toTimings(windows)).toEqual([
      { at: atOffset(0), startedAt: null },
      { at: atOffset(10_000), startedAt: atOffset(0) },
    ]);
  });

  test("each checkout is its own chain", async () => {
    const windows = await rebuild(
      [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: stopFixture, atMs: 10_000 },
      ],
      [
        {
          hook: userPromptSubmitFixture,
          boundary: SnapshotBoundary.Prompt,
          tree: TREE_A,
          atMs: UPLOAD_LAG_MS,
        },
        {
          hook: stopFixture,
          boundary: SnapshotBoundary.Stop,
          tree: TREE_B,
          worktreeKey: "e".repeat(64),
          atMs: 10_000 + UPLOAD_LAG_MS,
        },
      ],
    );
    expect(windows.map(({ startedAt }) => startedAt)).toEqual([null, null]);
  });

  test("a command's window opens at the hook its opener names, past skipped observations", async () => {
    const windows = await rebuild(
      [
        { event: userPromptSubmitFixture, atMs: 0 },
        {
          event: bashHook({
            hookEventName: ClaudeHookEventName.PreToolUse,
            toolUseId: FIRST_BASH_ID,
          }),
          atMs: 2_000,
        },
        {
          event: bashHook({
            hookEventName: ClaudeHookEventName.PostToolUse,
            toolUseId: FIRST_BASH_ID,
          }),
          atMs: 4_000,
        },
        {
          event: bashHook({
            hookEventName: ClaudeHookEventName.PreToolUse,
            toolUseId: SECOND_BASH_ID,
          }),
          atMs: 6_000,
        },
        {
          event: bashHook({
            hookEventName: ClaudeHookEventName.PostToolUse,
            toolUseId: SECOND_BASH_ID,
          }),
          atMs: 8_000,
        },
      ],
      [
        {
          hook: userPromptSubmitFixture,
          boundary: SnapshotBoundary.Prompt,
          tree: TREE_A,
          atMs: UPLOAD_LAG_MS,
        },
        // Neither of the first command's edges, nor the second's Pre, changed the tree.
        {
          hook: bashHook({
            hookEventName: ClaudeHookEventName.PostToolUse,
            toolUseId: SECOND_BASH_ID,
          }),
          boundary: SnapshotBoundary.ToolPost,
          openedBy: {
            boundary: SnapshotBoundary.ToolPre,
            sessionId: SESSION_ID,
            hookKey: SECOND_BASH_ID,
          },
          prevTree: TREE_A,
          tree: TREE_B,
          atMs: 8_000 + UPLOAD_LAG_MS,
        },
      ],
    );
    expect(toTimings(windows)).toEqual([
      { at: atOffset(0), startedAt: null },
      { at: atOffset(8_000), startedAt: atOffset(6_000) },
    ]);
    expect(windows.map(({ bracketToolUseId }) => bracketToolUseId)).toEqual([
      null,
      SECOND_BASH_ID,
    ]);
  });

  test("a window whose opener's hook never landed opens where the last one closed", async () => {
    const windows = await rebuild(
      [
        { event: userPromptSubmitFixture, atMs: 0 },
        { event: stopFixture, atMs: 10_000 },
      ],
      [
        {
          hook: userPromptSubmitFixture,
          boundary: SnapshotBoundary.Prompt,
          tree: TREE_A,
          atMs: UPLOAD_LAG_MS,
        },
        {
          hook: stopFixture,
          boundary: SnapshotBoundary.Stop,
          openedBy: {
            boundary: SnapshotBoundary.ToolPost,
            sessionId: SESSION_ID,
            hookKey: FIRST_BASH_ID,
          },
          prevTree: TREE_A,
          tree: TREE_B,
          atMs: 10_000 + UPLOAD_LAG_MS,
        },
      ],
    );
    expect(toTimings(windows)).toEqual([
      { at: atOffset(0), startedAt: null },
      { at: atOffset(10_000), startedAt: atOffset(0) },
    ]);
  });

  test("only a window from one command's Pre to its own Post brackets it", async () => {
    const windows = await rebuild(
      [
        {
          event: bashHook({
            hookEventName: ClaudeHookEventName.PreToolUse,
            toolUseId: FIRST_BASH_ID,
          }),
          atMs: 2_000,
        },
        {
          event: bashHook({
            hookEventName: ClaudeHookEventName.PostToolUse,
            toolUseId: FIRST_BASH_ID,
          }),
          atMs: 4_000,
        },
        {
          event: bashHook({
            hookEventName: ClaudeHookEventName.PreToolUse,
            toolUseId: SECOND_BASH_ID,
          }),
          atMs: 6_000,
        },
      ],
      [
        {
          hook: bashHook({
            hookEventName: ClaudeHookEventName.PostToolUse,
            toolUseId: FIRST_BASH_ID,
          }),
          boundary: SnapshotBoundary.ToolPost,
          openedBy: {
            boundary: SnapshotBoundary.ToolPre,
            sessionId: SESSION_ID,
            hookKey: FIRST_BASH_ID,
          },
          tree: TREE_B,
          atMs: 4_000 + UPLOAD_LAG_MS,
        },
        {
          hook: bashHook({
            hookEventName: ClaudeHookEventName.PreToolUse,
            toolUseId: SECOND_BASH_ID,
          }),
          boundary: SnapshotBoundary.ToolPre,
          openedBy: {
            boundary: SnapshotBoundary.ToolPost,
            sessionId: SESSION_ID,
            hookKey: FIRST_BASH_ID,
          },
          prevTree: TREE_B,
          tree: TREE_C,
          atMs: 6_000 + UPLOAD_LAG_MS,
        },
      ],
    );
    expect(windows.map(({ bracketToolUseId }) => bracketToolUseId)).toEqual([
      FIRST_BASH_ID,
      null,
    ]);
    expect(toTimings(windows)).toEqual([
      { at: atOffset(4_000), startedAt: atOffset(2_000) },
      { at: atOffset(6_000), startedAt: atOffset(4_000) },
    ]);
  });

  test("a command's edges snap to its span when the async Pre lands late", async () => {
    const windows = await rebuild(
      [
        { event: userPromptSubmitFixture, atMs: 0 },
        // Delivered a second after the command finished, which began 2s before its Post.
        {
          event: bashHook({
            hookEventName: ClaudeHookEventName.PostToolUse,
            toolUseId: FIRST_BASH_ID,
          }),
          atMs: 8_000,
        },
        {
          event: bashHook({
            hookEventName: ClaudeHookEventName.PreToolUse,
            toolUseId: FIRST_BASH_ID,
          }),
          atMs: 9_000,
        },
      ],
      [
        {
          hook: userPromptSubmitFixture,
          boundary: SnapshotBoundary.Prompt,
          tree: TREE_A,
          atMs: UPLOAD_LAG_MS,
        },
        {
          hook: bashHook({
            hookEventName: ClaudeHookEventName.PreToolUse,
            toolUseId: FIRST_BASH_ID,
          }),
          boundary: SnapshotBoundary.ToolPre,
          openedBy: {
            boundary: SnapshotBoundary.Prompt,
            sessionId: SESSION_ID,
            hookKey: PROMPT_ID,
          },
          prevTree: TREE_A,
          tree: TREE_B,
          atMs: 9_000 + UPLOAD_LAG_MS,
        },
      ],
    );
    expect(toTimings(windows)).toEqual([
      { at: atOffset(0), startedAt: null },
      { at: atOffset(6_000), startedAt: atOffset(0) },
    ]);
  });
});
