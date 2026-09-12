import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { describe, expect, test } from "bun:test";
import {
  AgentStreamEventKind,
  AgentTurnErrorKind,
  AgentTurnOutcome,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import type { AgentStreamEvent } from "@/lib/schemas";
import {
  initialMapClaudeMessageState,
  mapClaudeMessage,
  type MapClaudeMessageInput,
  type MapClaudeMessageState,
} from "../map-claude-message.ts";

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

// The mapper reads a small subset of each SDK message; fixtures carry that subset
// and cast, standing in for output recorded from the pinned SDK.
type Usage = {
  input_tokens: number;
  cache_creation_input_tokens: number;
  cache_read_input_tokens: number;
  output_tokens: number;
};

function usage(partial: Partial<Usage>): Usage {
  return {
    input_tokens: 0,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 0,
    output_tokens: 0,
    ...partial,
  };
}

function initMessage(sessionId: string): SDKMessage {
  return { type: "system", subtype: "init", session_id: sessionId } as unknown as SDKMessage;
}

function streamTextDelta(text: string, parentToolUseId: string | null = null): SDKMessage {
  return {
    type: "stream_event",
    parent_tool_use_id: parentToolUseId,
    event: { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
  } as unknown as SDKMessage;
}

function assistantText(text: string, parentToolUseId: string | null = null): SDKMessage {
  return {
    type: "assistant",
    parent_tool_use_id: parentToolUseId,
    message: { content: [{ type: "text", text }] },
  } as unknown as SDKMessage;
}

function assistantTextAndTools(
  text: string,
  tools: { id: string; name: string; input: unknown }[],
): SDKMessage {
  return {
    type: "assistant",
    parent_tool_use_id: null,
    message: {
      content: [
        { type: "text", text },
        ...tools.map((tool) => ({ type: "tool_use", ...tool })),
      ],
    },
  } as unknown as SDKMessage;
}

function userToolResult(
  toolUseId: string,
  text: string,
  isError: boolean,
): SDKMessage {
  return {
    type: "user",
    parent_tool_use_id: null,
    message: {
      role: "user",
      content: [{ type: "tool_result", tool_use_id: toolUseId, content: text, is_error: isError }],
    },
  } as unknown as SDKMessage;
}

function resultSuccess(input: {
  totalCostUsd: number;
  usage: Usage;
  isError?: boolean;
  apiErrorStatus?: number;
}): SDKMessage {
  return {
    type: "result",
    subtype: "success",
    is_error: input.isError ?? false,
    api_error_status: input.apiErrorStatus ?? null,
    total_cost_usd: input.totalCostUsd,
    usage: input.usage,
  } as unknown as SDKMessage;
}

function resultError(subtype: string, usage: Usage): SDKMessage {
  return {
    type: "result",
    subtype,
    is_error: true,
    total_cost_usd: 0,
    usage,
  } as unknown as SDKMessage;
}

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Folds a whole turn's inputs through the reducer, returning the final state and
// the flat event stream, the shape a fixture assertion reads.
function run(
  inputs: MapClaudeMessageInput[],
  start: MapClaudeMessageState = initialMapClaudeMessageState(),
): { state: MapClaudeMessageState; events: AgentStreamEvent[] } {
  let state = start;
  const events: AgentStreamEvent[] = [];
  for (const input of inputs) {
    const result = mapClaudeMessage(state, input);
    state = result.state;
    events.push(...result.events);
  }
  return { state, events };
}

function sdk(message: SDKMessage): MapClaudeMessageInput {
  return { kind: "sdk", message };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("mapClaudeMessage", () => {
  test("maps a plain text turn to init, delta, message, completed result", () => {
    const { state, events } = run([
      sdk(initMessage("sess-1")),
      sdk(streamTextDelta("Hel")),
      sdk(streamTextDelta("lo")),
      sdk(assistantText("Hello")),
      sdk(resultSuccess({ totalCostUsd: 0.002, usage: usage({ input_tokens: 10, output_tokens: 5 }) })),
    ]);

    expect(events).toEqual([
      { kind: AgentStreamEventKind.SessionInit, payload: { providerSessionId: "sess-1" } },
      { kind: AgentStreamEventKind.AssistantDelta, payload: { ordinal: 0, text: "Hel" } },
      { kind: AgentStreamEventKind.AssistantDelta, payload: { ordinal: 0, text: "lo" } },
      { kind: AgentStreamEventKind.AssistantMessage, payload: { ordinal: 0, text: "Hello" } },
      {
        kind: AgentStreamEventKind.TurnResult,
        payload: {
          ordinal: 0,
          outcome: AgentTurnOutcome.Completed,
          errorKind: null,
          durationMs: 0,
          msToFirstToken: null,
          inputTokens: 10,
          outputTokens: 5,
          reportedCostNanoUsd: 2_000_000,
          toolUseCount: 0,
          providerSessionId: "sess-1",
        },
      },
    ]);
    expect(state.providerSessionId).toBe("sess-1");
    expect(state.lastResultCostUsd).toBe(0.002);
  });

  test("maps a multi-tool turn and charges only the within-process cost delta", () => {
    const first = run([
      sdk(initMessage("sess-2")),
      sdk(resultSuccess({ totalCostUsd: 0.001, usage: usage({ output_tokens: 1 }) })),
    ]);
    const { events } = run(
      [
        sdk(
          assistantTextAndTools("Reading and searching", [
            { id: "tu-1", name: "Read", input: { file_path: "/repo/a.ts" } },
            { id: "tu-2", name: "Grep", input: { pattern: "TODO" } },
          ]),
        ),
        sdk(userToolResult("tu-1", "file body", false)),
        sdk(userToolResult("tu-2", "no matches", true)),
        sdk(resultSuccess({ totalCostUsd: 0.003, usage: usage({ input_tokens: 4, cache_read_input_tokens: 6, output_tokens: 2 }) })),
      ],
      first.state,
    );

    expect(events[0]).toEqual({
      kind: AgentStreamEventKind.AssistantMessage,
      payload: { ordinal: 0, text: "Reading and searching" },
    });
    expect(events[1]).toEqual({
      kind: AgentStreamEventKind.ToolUse,
      payload: {
        ordinal: 0,
        toolUseId: "tu-1",
        toolName: "Read",
        toolKind: WorkbenchToolKind.FileRead,
        detail: { toolKind: WorkbenchToolKind.FileRead, path: "/repo/a.ts" },
      },
    });
    expect(events[2]).toMatchObject({
      kind: AgentStreamEventKind.ToolUse,
      payload: { toolUseId: "tu-2", toolKind: WorkbenchToolKind.Search },
    });
    expect(events[3]).toEqual({
      kind: AgentStreamEventKind.ToolResult,
      payload: {
        ordinal: 0,
        toolUseId: "tu-1",
        isError: false,
        output: { text: "file body", omittedChars: 0 },
        durationMs: 0,
      },
    });
    expect(events[4]).toMatchObject({
      kind: AgentStreamEventKind.ToolResult,
      payload: { toolUseId: "tu-2", isError: true },
    });
    const result = events[5];
    if (result?.kind !== AgentStreamEventKind.TurnResult) throw new Error("no result");
    expect(result.payload.inputTokens).toBe(10);
    expect(result.payload.reportedCostNanoUsd).toBe(2_000_000);
    expect(result.payload.outcome).toBe(AgentTurnOutcome.Completed);
  });

  test("drops a subagent's frames", () => {
    const { events } = run([
      sdk(streamTextDelta("inner", "parent-tu")),
      sdk(assistantText("inner reasoning", "parent-tu")),
    ]);
    expect(events).toEqual([]);
  });

  test("marks the turn interrupted once an interrupt was requested", () => {
    const { events } = run([
      sdk(initMessage("sess-3")),
      sdk(assistantText("partial")),
      { kind: "interrupt_requested" },
      sdk(resultSuccess({ totalCostUsd: 0.001, usage: usage({ output_tokens: 1 }) })),
    ]);
    const result = events.at(-1);
    if (result?.kind !== AgentStreamEventKind.TurnResult) throw new Error("no result");
    expect(result.payload.outcome).toBe(AgentTurnOutcome.Interrupted);
    expect(result.payload.errorKind).toBeNull();
  });

  test("reads a 401 result as a credential-invalid failure", () => {
    const { events } = run([
      sdk(initMessage("sess-4")),
      sdk(resultSuccess({ totalCostUsd: 0, isError: true, apiErrorStatus: 401, usage: usage({}) })),
    ]);
    const result = events.at(-1);
    if (result?.kind !== AgentStreamEventKind.TurnResult) throw new Error("no result");
    expect(result.payload.outcome).toBe(AgentTurnOutcome.Failed);
    expect(result.payload.errorKind).toBe(AgentTurnErrorKind.CredentialInvalid);
  });

  test("reads a max-turns error result as a turn-limit failure", () => {
    const { events } = run([
      sdk(resultError("error_max_turns", usage({ input_tokens: 3, output_tokens: 1 }))),
    ]);
    const result = events.at(-1);
    if (result?.kind !== AgentStreamEventKind.TurnResult) throw new Error("no result");
    expect(result.payload.errorKind).toBe(AgentTurnErrorKind.TurnLimit);
  });

  test("synthesizes a failed result when the process exits mid-turn", () => {
    const { events } = run([
      sdk(initMessage("sess-5")),
      sdk(assistantText("half a thou")),
      { kind: "process_exit", message: "process exited with code 137" },
    ]);
    expect(events.at(-2)).toEqual({
      kind: AgentStreamEventKind.AgentError,
      payload: {
        errorKind: AgentTurnErrorKind.ProviderCrashed,
        message: "process exited with code 137",
      },
    });
    const result = events.at(-1);
    if (result?.kind !== AgentStreamEventKind.TurnResult) throw new Error("no result");
    expect(result.payload).toEqual({
      ordinal: 0,
      outcome: AgentTurnOutcome.Failed,
      errorKind: AgentTurnErrorKind.ProviderCrashed,
      durationMs: 0,
      msToFirstToken: null,
      inputTokens: 0,
      outputTokens: 0,
      reportedCostNanoUsd: null,
      toolUseCount: 0,
      providerSessionId: "sess-5",
    });
  });

  test("emits only an error when the process exits between turns", () => {
    const { events } = run([
      sdk(initMessage("sess-6")),
      sdk(resultSuccess({ totalCostUsd: 0.001, usage: usage({ output_tokens: 1 }) })),
      { kind: "process_exit", message: "gone" },
    ]);
    expect(events.at(-1)).toEqual({
      kind: AgentStreamEventKind.AgentError,
      payload: { errorKind: AgentTurnErrorKind.ProviderCrashed, message: "gone" },
    });
  });
});
