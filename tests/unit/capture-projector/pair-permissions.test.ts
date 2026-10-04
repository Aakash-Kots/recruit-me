import { describe, expect, test } from "vitest";
import { CAPTURE_PERMISSION_PAIR_WINDOW_MS } from "@/lib/constants/capture";
import { AgentSpanKind, AgentSpanOutcome } from "@/lib/enums/capture";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import type { ClaudeHookEvent } from "@/lib/schemas";
import type { AgentSpanRow } from "@/lib/types/capture";
import {
  permissionRequestFixture,
  postToolUseEditAppliedFixture,
  preToolUseEditFixture,
  stopFixture,
  userPromptSubmitFixture,
} from "../harness/claude-hook-fixtures";
import { atOffset, type HookStep, projectHooks } from "./_capture-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BASH_POST: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PostToolUse,
  session_id: permissionRequestFixture.session_id,
  cwd: permissionRequestFixture.cwd,
  prompt_id: permissionRequestFixture.prompt_id,
  tool_name: "Bash",
  tool_use_id: "toolu_01BASHRUN",
  tool_input: { command: "bun test" },
  tool_response: { stdout: "12 passed", stderr: "", interrupted: false },
  duration_ms: 1_500,
};

const BASH_DENIED: ClaudeHookEvent = {
  hook_event_name: ClaudeHookEventName.PermissionDenied,
  session_id: permissionRequestFixture.session_id,
  cwd: permissionRequestFixture.cwd,
  prompt_id: permissionRequestFixture.prompt_id,
  tool_name: "Bash",
  tool_input: { command: "bun test" },
  reason: "The user declined.",
};

const EDIT_REQUEST: ClaudeHookEvent = {
  ...permissionRequestFixture,
  tool_name: "Edit",
  tool_input: preToolUseEditFixture.tool_input,
};

const OTHER_FILE_EDIT_REQUEST: ClaudeHookEvent = {
  ...permissionRequestFixture,
  tool_name: "Edit",
  tool_input: {
    file_path: `${permissionRequestFixture.cwd}/src/other.ts`,
    old_string: "a",
    new_string: "b",
  },
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function projectPermissionSpans(
  steps: readonly HookStep[],
): Promise<AgentSpanRow[]> {
  const { spans } = await projectHooks([
    { event: userPromptSubmitFixture, atMs: 0 },
    ...steps,
  ]);
  return spans
    .filter(({ kind }) => kind === AgentSpanKind.Permission)
    .toSorted(
      (left, right) => left.startedAt.getTime() - right.startedAt.getTime(),
    );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("pairPermissions", () => {
  test("the gated call finishing allows the request and parents it", async () => {
    const { spans } = await projectHooks([
      { event: userPromptSubmitFixture, atMs: 0 },
      { event: permissionRequestFixture, atMs: 1_000 },
      { event: BASH_POST, atMs: 4_000 },
    ]);
    const request = spans.find(({ kind }) => kind === AgentSpanKind.Permission);
    const call = spans.find(({ kind }) => kind === AgentSpanKind.ToolCall);
    expect(request).toMatchObject({
      outcome: AgentSpanOutcome.Allowed,
      endedAt: atOffset(4_000),
      parentSpanId: call?.id,
    });
    expect(call?.startedAt).toEqual(atOffset(2_500));
  });

  test("a denial denies the request with its reason", async () => {
    const [request] = await projectPermissionSpans([
      { event: permissionRequestFixture, atMs: 1_000 },
      { event: BASH_DENIED, atMs: 2_000 },
    ]);
    expect(request).toMatchObject({
      outcome: AgentSpanOutcome.Denied,
      endedAt: atOffset(2_000),
      detail: { deniedReason: "The user declined." },
    });
  });

  test("a denial then an allowed retry pair as two requests", async () => {
    const requests = await projectPermissionSpans([
      { event: permissionRequestFixture, atMs: 1_000 },
      { event: BASH_DENIED, atMs: 2_000 },
      { event: permissionRequestFixture, atMs: 3_000 },
      { event: BASH_POST, atMs: 6_000 },
    ]);
    expect(
      requests.map(({ outcome, endedAt }) => ({ outcome, endedAt })),
    ).toEqual([
      { outcome: AgentSpanOutcome.Denied, endedAt: atOffset(2_000) },
      { outcome: AgentSpanOutcome.Allowed, endedAt: atOffset(6_000) },
    ]);
  });

  test("an edit pairs with the call on its path that opened beside it", async () => {
    const requests = await projectPermissionSpans([
      { event: OTHER_FILE_EDIT_REQUEST, atMs: 900 },
      { event: EDIT_REQUEST, atMs: 1_000 },
      { event: preToolUseEditFixture, atMs: 1_200 },
      { event: postToolUseEditAppliedFixture, atMs: 3_000 },
    ]);
    expect(
      requests.map(({ targetPaths, outcome }) => ({ targetPaths, outcome })),
    ).toEqual([
      { targetPaths: ["src/other.ts"], outcome: AgentSpanOutcome.Open },
      { targetPaths: ["src/greet.ts"], outcome: AgentSpanOutcome.Allowed },
    ]);
  });

  test("an edit call that opened past the path skew does not pair", async () => {
    const [request] = await projectPermissionSpans([
      { event: EDIT_REQUEST, atMs: 1_000 },
      { event: preToolUseEditFixture, atMs: 7_000 },
      { event: postToolUseEditAppliedFixture, atMs: 8_000 },
    ]);
    expect(request?.outcome).toBe(AgentSpanOutcome.Open);
  });

  test("a request still unanswered when its turn ends stays open", async () => {
    const [request] = await projectPermissionSpans([
      { event: permissionRequestFixture, atMs: 1_000 },
      { event: stopFixture, atMs: 2_000 },
      { event: BASH_POST, atMs: 4_000 },
    ]);
    expect(request).toMatchObject({
      outcome: AgentSpanOutcome.Open,
      endedAt: null,
    });
  });

  test("an answer past the pair window leaves the request open", async () => {
    const [request] = await projectPermissionSpans([
      { event: permissionRequestFixture, atMs: 1_000 },
      { event: BASH_POST, atMs: 1_000 + CAPTURE_PERMISSION_PAIR_WINDOW_MS + 1 },
    ]);
    expect(request?.outcome).toBe(AgentSpanOutcome.Open);
  });
});
