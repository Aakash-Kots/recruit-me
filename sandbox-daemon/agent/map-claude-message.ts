import type { SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import {
  AgentStreamEventKind,
  AgentTurnErrorKind,
  AgentTurnOutcome,
} from "@/lib/enums/workbench";
import { truncateToolOutput } from "@/lib/helpers/workbench/truncate-tool-output";
import type { AgentStreamEvent } from "@/lib/schemas";
import { classifyClaudeTool } from "@/lib/helpers/workbench/classify-claude-tool";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One input to the reducer: a raw SDK message, or a control fact the supervisor injects. */
export type MapClaudeMessageInput =
  | { kind: "sdk"; message: SDKMessage }
  | { kind: "interrupt_requested" }
  | { kind: "process_exit"; message: string };

/** Per-process reducer state, reset whenever the Claude process respawns. */
export type MapClaudeMessageState = {
  /** Captured from the init message, echoed on every `turn_result` for the next resume. */
  providerSessionId: string | null;
  /** Cumulative cost of the last result, so a turn's cost is a within-process delta. */
  lastResultCostUsd: number;
  /** Set by an injected interrupt; makes the next `turn_result` an `interrupted`. */
  interruptRequested: boolean;
  /** True once a turn has produced output but not yet its result, for crash synthesis. */
  turnOpen: boolean;
};

/** The reducer's output: the next state plus the events this input produced. */
export type MapClaudeMessageResult = {
  state: MapClaudeMessageState;
  events: AgentStreamEvent[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NANO_USD_PER_USD = 1_000_000_000;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_TOO_MANY_REQUESTS = 429;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The reducer never assigns ordinals; the supervisor stamps them per persisted row. */
const UNSTAMPED_ORDINAL = 0;

// The supervisor overwrites these on the daemon clock, so the reducer leaves them
// zeroed — it cannot see wall-clock spawn or tool timing from message content alone.
const UNMEASURED_DURATION_MS = 0;

/** Fresh state for a newly spawned (or respawned) Claude process. */
export function initialMapClaudeMessageState(): MapClaudeMessageState {
  return {
    providerSessionId: null,
    lastResultCostUsd: 0,
    interruptRequested: false,
    turnOpen: false,
  };
}

function readString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

// A tool_result's content is either a plain string or an array of blocks; only its
// text carries to the transcript, images and other block kinds are dropped.
function extractToolResultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((block) =>
      typeof block === "object" && block !== null && "type" in block
        ? (readString((block as Record<string, unknown>).text) ?? "")
        : "",
    )
    .join("");
}

// An API error result names its own failure kind through the HTTP status; the
// early-stop subtypes name theirs through the subtype itself.
function classifyResultError(
  message: Extract<SDKMessage, { type: "result" }>,
): AgentTurnErrorKind {
  if (message.subtype === "error_max_turns") return AgentTurnErrorKind.TurnLimit;
  const status =
    message.subtype === "success" ? (message.api_error_status ?? null) : null;
  if (status === HTTP_UNAUTHORIZED || status === HTTP_FORBIDDEN) {
    return AgentTurnErrorKind.CredentialInvalid;
  }
  if (status === HTTP_TOO_MANY_REQUESTS) return AgentTurnErrorKind.RateLimited;
  return AgentTurnErrorKind.ExecutionError;
}

function toReportedCostNanoUsd(
  totalCostUsd: number,
  lastResultCostUsd: number,
): number {
  const deltaUsd = totalCostUsd - lastResultCostUsd;
  return Math.max(0, Math.round(deltaUsd * NANO_USD_PER_USD));
}

// /////////////////////////////////////////////
/* Reducers */
// /////////////////////////////////////////////

function reduceResult(
  state: MapClaudeMessageState,
  message: Extract<SDKMessage, { type: "result" }>,
): MapClaudeMessageResult {
  const succeeded = message.subtype === "success" && !message.is_error;
  const outcome = state.interruptRequested
    ? AgentTurnOutcome.Interrupted
    : succeeded
      ? AgentTurnOutcome.Completed
      : AgentTurnOutcome.Failed;
  const errorKind =
    outcome === AgentTurnOutcome.Failed ? classifyResultError(message) : null;
  const usage = message.usage;
  return {
    state: {
      ...state,
      lastResultCostUsd: message.total_cost_usd,
      interruptRequested: false,
      turnOpen: false,
    },
    events: [
      {
        kind: AgentStreamEventKind.TurnResult,
        payload: {
          ordinal: UNSTAMPED_ORDINAL,
          outcome,
          errorKind,
          durationMs: UNMEASURED_DURATION_MS,
          msToFirstToken: null,
          inputTokens:
            usage.input_tokens +
            usage.cache_creation_input_tokens +
            usage.cache_read_input_tokens,
          outputTokens: usage.output_tokens,
          reportedCostNanoUsd: toReportedCostNanoUsd(
            message.total_cost_usd,
            state.lastResultCostUsd,
          ),
          toolUseCount: 0,
          providerSessionId: state.providerSessionId,
        },
      },
    ],
  };
}

// The complete assistant message finalizes each streamed text block and turns its
// tool_use blocks into classified events, in the order the model emitted them.
function reduceAssistant(
  state: MapClaudeMessageState,
  message: Extract<SDKMessage, { type: "assistant" }>,
): MapClaudeMessageResult {
  const events: AgentStreamEvent[] = [];
  for (const block of message.message.content) {
    if (block.type === "text") {
      events.push({
        kind: AgentStreamEventKind.AssistantMessage,
        payload: { ordinal: UNSTAMPED_ORDINAL, text: block.text },
      });
      continue;
    }
    if (block.type === "tool_use") {
      const detail = classifyClaudeTool({
        toolName: block.name,
        input: block.input,
      });
      events.push({
        kind: AgentStreamEventKind.ToolUse,
        payload: {
          ordinal: UNSTAMPED_ORDINAL,
          toolUseId: block.id,
          toolName: block.name,
          toolKind: detail.toolKind,
          detail,
        },
      });
    }
  }
  return { state: { ...state, turnOpen: true }, events };
}

function reduceUser(
  state: MapClaudeMessageState,
  message: Extract<SDKMessage, { type: "user" }>,
): MapClaudeMessageResult {
  const content = message.message.content;
  if (typeof content === "string") return { state, events: [] };
  const events: AgentStreamEvent[] = [];
  for (const block of content) {
    if (block.type !== "tool_result") continue;
    events.push({
      kind: AgentStreamEventKind.ToolResult,
      payload: {
        ordinal: UNSTAMPED_ORDINAL,
        toolUseId: block.tool_use_id,
        isError: block.is_error ?? false,
        output: truncateToolOutput(extractToolResultText(block.content)),
        durationMs: UNMEASURED_DURATION_MS,
      },
    });
  }
  return { state, events };
}

function reduceStreamEvent(
  state: MapClaudeMessageState,
  message: Extract<SDKMessage, { type: "stream_event" }>,
): MapClaudeMessageResult {
  const event = message.event;
  if (
    event.type !== "content_block_delta" ||
    event.delta.type !== "text_delta"
  ) {
    return { state, events: [] };
  }
  return {
    state: { ...state, turnOpen: true },
    events: [
      {
        kind: AgentStreamEventKind.AssistantDelta,
        payload: { ordinal: UNSTAMPED_ORDINAL, text: event.delta.text },
      },
    ],
  };
}

function reduceSdkMessage(
  state: MapClaudeMessageState,
  message: SDKMessage,
): MapClaudeMessageResult {
  if (message.type === "system" && message.subtype === "init") {
    return {
      state: { ...state, providerSessionId: message.session_id },
      events: [
        {
          kind: AgentStreamEventKind.SessionInit,
          payload: { providerSessionId: message.session_id },
        },
      ],
    };
  }
  if (message.type === "result") return reduceResult(state, message);
  // A subagent's own text and tools stay inside the Task tool in v1, so its
  // frames — the ones stamped with a parent tool use — produce nothing.
  if (message.type === "assistant") {
    if (message.parent_tool_use_id !== null) return { state, events: [] };
    return reduceAssistant(state, message);
  }
  if (message.type === "user") {
    if (message.parent_tool_use_id !== null) return { state, events: [] };
    return reduceUser(state, message);
  }
  if (message.type === "stream_event") {
    if (message.parent_tool_use_id !== null) return { state, events: [] };
    return reduceStreamEvent(state, message);
  }
  return { state, events: [] };
}

// A crashed process still owes its open turn a result, so the reducer synthesizes a
// failed one after the error event; a crash between turns emits only the error.
function reduceProcessExit(
  state: MapClaudeMessageState,
  detail: string,
): MapClaudeMessageResult {
  const errorEvent: AgentStreamEvent = {
    kind: AgentStreamEventKind.AgentError,
    payload: { errorKind: AgentTurnErrorKind.ProviderCrashed, message: detail },
  };
  if (!state.turnOpen) {
    return { state, events: [errorEvent] };
  }
  return {
    state: { ...state, interruptRequested: false, turnOpen: false },
    events: [
      errorEvent,
      {
        kind: AgentStreamEventKind.TurnResult,
        payload: {
          ordinal: UNSTAMPED_ORDINAL,
          outcome: AgentTurnOutcome.Failed,
          errorKind: AgentTurnErrorKind.ProviderCrashed,
          durationMs: UNMEASURED_DURATION_MS,
          msToFirstToken: null,
          inputTokens: 0,
          outputTokens: 0,
          reportedCostNanoUsd: null,
          toolUseCount: 0,
          providerSessionId: state.providerSessionId,
        },
      },
    ],
  };
}

// /////////////////////////////////////////////
/* Mapper */
// /////////////////////////////////////////////

// One pure step so the whole translation is fixture-testable off recorded SDK
// output, with no live process, credential or clock in the loop.
/** Fold one SDK message or control fact into the next state and the events it yields. */
export function mapClaudeMessage(
  state: MapClaudeMessageState,
  input: MapClaudeMessageInput,
): MapClaudeMessageResult {
  switch (input.kind) {
    case "sdk":
      return reduceSdkMessage(state, input.message);
    case "interrupt_requested":
      return { state: { ...state, interruptRequested: true }, events: [] };
    case "process_exit":
      return reduceProcessExit(state, input.message);
  }
}
