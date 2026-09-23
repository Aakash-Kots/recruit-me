import { describe, expect, test } from "vitest";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import { toSubagentSessionPatch } from "@/lib/helpers/harness/to-subagent-session-patch";
import type { ClaudeHookEvent } from "@/lib/schemas";
import {
  postToolUseAgentAsyncFixture,
  postToolUseAgentFixture,
} from "./claude-hook-fixtures";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toolResponseOf(event: ClaudeHookEvent): unknown {
  if (event.hook_event_name !== ClaudeHookEventName.PostToolUse) {
    throw new Error("expected a PostToolUse fixture");
  }
  return event.tool_response;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toSubagentSessionPatch", () => {
  test("reads a completed sub-agent's model, tokens and duration", () => {
    expect(toSubagentSessionPatch(toolResponseOf(postToolUseAgentFixture))).toEqual({
      agentId: "a9465b0fec5bb2d25",
      model: "claude-sonnet-5",
      inputTokens: 2,
      outputTokens: 61,
      cacheReadTokens: 12561,
      cacheCreationTokens: 1394,
      totalDurationMs: 3602,
    });
  });

  test("keeps only the id and model of a background launch", () => {
    expect(
      toSubagentSessionPatch(toolResponseOf(postToolUseAgentAsyncFixture)),
    ).toEqual({
      agentId: "a76ced2a1dfdf105b",
      model: "claude-sonnet-5",
      inputTokens: null,
      outputTokens: null,
      cacheReadTokens: null,
      cacheCreationTokens: null,
      totalDurationMs: null,
    });
  });

  test("returns null for a response it does not recognise", () => {
    expect(toSubagentSessionPatch("Defined at src/math.ts:1.")).toBeNull();
    expect(toSubagentSessionPatch({ status: "completed" })).toBeNull();
  });
});
