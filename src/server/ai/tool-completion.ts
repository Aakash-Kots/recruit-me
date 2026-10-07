import type OpenAI from "openai";
import { APIUserAbortError } from "openai";
import { z } from "zod/v4";
import {
  TOOL_ARGUMENTS_NOT_JSON_MESSAGE,
  TOOL_INVALID_ARGUMENTS_PREFIX,
} from "@/lib/constants/ai";
import { LlmProvider, ToolCompletionEventKind } from "@/lib/enums/ai";
import { AppError } from "@/lib/errors/common";
import { accumulateToolCallDeltas } from "@/lib/helpers/ai/accumulate-tool-call-deltas";
import { readOpenRouterUsage } from "@/lib/helpers/ai/read-openrouter-usage";
import { toStrictJsonSchema } from "@/lib/helpers/ai/to-strict-json-schema";
import {
  truncateToolResult,
  wrapToolResultForModel,
} from "@/lib/helpers/copilot/format-tool-result";
import type {
  AccumulatedToolCall,
  ToolCompletionEvent,
  ToolCompletionInput,
  ToolCompletionMessage,
  ToolDefinition,
  ToolExecutionContext,
} from "@/lib/types/ai";
import { openrouter } from "@/server/ai/openrouter";
import { recordLlmUsage } from "@/server/observability/record-llm-usage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToolArgumentsOutcome =
  | { ok: true; value: unknown }
  | { ok: false; failure: string };

type StreamToolTurnsInput<TName extends string> = {
  input: ToolCompletionInput<TName>;
  toolsByName: Map<string, ToolDefinition<TName>>;
  toolParams: OpenAI.Chat.Completions.ChatCompletionTool[];
};

type ExecuteToolInput = {
  tool: ToolDefinition;
  args: unknown;
  context: ToolExecutionContext;
  maxChars: number;
};

// `text` is what the recruiter's card shows and, on success, what the model reads.
type ToolExecutionOutcome = {
  text: string;
  truncated: boolean;
  isError: boolean;
};

// `models`, `provider` and `usage` are OpenRouter extensions the OpenAI SDK's param
// type does not know about, so the streaming body is typed here and passed as a variable.
type ToolCompletionBody =
  OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming & {
    models: string[];
    provider: { require_parameters: boolean };
    usage: { include: boolean };
  };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Convert the registry into OpenAI function tools with strict argument schemas. */
function toChatCompletionTools(
  tools: ToolDefinition[],
): OpenAI.Chat.Completions.ChatCompletionTool[] {
  return tools.map((tool) => {
    const { $schema: _ignored, ...jsonSchema } = z.toJSONSchema(
      tool.inputSchema,
      { io: "output" },
    );
    return {
      type: "function",
      function: {
        name: tool.name,
        description: tool.description,
        parameters: toStrictJsonSchema(jsonSchema) as Record<string, unknown>,
        strict: true,
      },
    };
  });
}

/** Parse a streamed tool call's argument string, tolerating an empty body. */
function parseToolArguments(raw: string): ToolArgumentsOutcome {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { ok: true, value: {} };
  try {
    return { ok: true, value: JSON.parse(trimmed) };
  } catch {
    return { ok: false, failure: TOOL_ARGUMENTS_NOT_JSON_MESSAGE };
  }
}

/** A tool message carrying an error, fed back so the model can correct itself. */
function toToolErrorMessage(
  callId: string,
  message: string,
): ToolCompletionMessage {
  return { role: "tool", tool_call_id: callId, content: message };
}

/** A thinking model's streamed reasoning fragment, which OpenRouter adds to the delta. */
function readReasoningDelta(delta: object): string {
  if (!("reasoning" in delta)) return "";
  return typeof delta.reasoning === "string" ? delta.reasoning : "";
}

// Only an `AppError` is an expected failure the model can act on, such as a wrong id;
// anything else is a bug, so it rethrows and fails the turn loudly.
/** Run one validated tool call, turning an expected domain error into a result. */
async function executeTool({
  tool,
  args,
  context,
  maxChars,
}: ExecuteToolInput): Promise<ToolExecutionOutcome> {
  try {
    const result = await tool.execute(args, context);
    const serialised = JSON.stringify(result) ?? "null";
    return { ...truncateToolResult(serialised, maxChars), isError: false };
  } catch (error: unknown) {
    if (!(error instanceof AppError)) throw error;
    const text = JSON.stringify({
      error: { code: error.code, message: error.message },
    });
    return { text, truncated: false, isError: true };
  }
}

// Names the model chain and HTTP status so a dead slug or an exhausted free tier is
// obvious in the log and the UI instead of collapsing to "the model call failed".
/** A diagnosable one-line description of a failed tool loop. */
function describeFailure(models: readonly string[], error: unknown): string {
  const status = (error as { status?: number }).status;
  const reason =
    error instanceof Error ? error.message : "the model call failed";
  const statusText = typeof status === "number" ? ` (HTTP ${status})` : "";
  return `openrouter ${models.join(" → ")}${statusText}: ${reason}`;
}

// No try/catch here: a failure throws so the caller reports it once, and a
// caller-side abort propagates untouched.
/** Stream the tool loop, running tools server-side until the model settles. */
async function* streamToolTurns<TName extends string>({
  input,
  toolsByName,
  toolParams,
}: StreamToolTurnsInput<TName>): AsyncGenerator<ToolCompletionEvent<TName>> {
  let messages: ToolCompletionMessage[] = [...input.messages];

  for (let turn = 0; turn < input.maxToolTurns; turn += 1) {
    // The last allowed request drops tools, so the model must answer with what
    // it has rather than call a tool whose result it could never read.
    const isFinalTurn = turn === input.maxToolTurns - 1;
    if (turn > 0) yield { kind: ToolCompletionEventKind.RoundStarted };

    // OpenRouter walks `models` in order within this one request, so a 429 or 5xx
    // on the role candidate model falls through before any token reaches the recruiter.
    const body: ToolCompletionBody = {
      model: input.models[0] ?? "",
      models: [...input.models],
      messages,
      stream: true,
      stream_options: { include_usage: true },
      usage: { include: true },
      provider: { require_parameters: true },
      ...(isFinalTurn ? {} : { tools: toolParams, tool_choice: "auto" }),
    };
    const stream = await openrouter.chat.completions.create(body, {
      signal: input.signal,
      timeout: input.timeoutMs,
    });

    let answerText = "";
    let toolCalls: AccumulatedToolCall[] = [];
    let usageRaw: unknown = null;
    let servingModel = input.models[0] ?? "";

    for await (const chunk of stream) {
      if (typeof chunk.model === "string" && chunk.model.length > 0) {
        servingModel = chunk.model;
      }
      if (chunk.usage) usageRaw = chunk.usage;
      const delta = chunk.choices[0]?.delta;
      if (delta === undefined) continue;
      // Reasoning streams apart from the answer and never joins `answerText`, so the
      // model's scratchpad is shown to the recruiter but not replayed to the model.
      const reasoning = readReasoningDelta(delta);
      if (reasoning.length > 0) {
        yield { kind: ToolCompletionEventKind.ReasoningDelta, text: reasoning };
      }
      if (typeof delta.content === "string" && delta.content.length > 0) {
        answerText += delta.content;
        yield { kind: ToolCompletionEventKind.Delta, text: delta.content };
      }
      toolCalls = accumulateToolCallDeltas(toolCalls, delta.tool_calls);
    }

    const usage = readOpenRouterUsage(usageRaw);
    await recordLlmUsage({
      stage: input.stage,
      modelId: servingModel,
      providerSlug: LlmProvider.OpenRouter,
      ...usage,
    });

    const completedCalls = toolCalls.filter(
      (call) => call.id.length > 0 && call.name.length > 0,
    );

    if (isFinalTurn || completedCalls.length === 0) {
      yield { kind: ToolCompletionEventKind.Done, usage, servingModel };
      return;
    }

    messages = [
      ...messages,
      {
        role: "assistant",
        content: answerText.length > 0 ? answerText : null,
        tool_calls: completedCalls.map((call) => ({
          id: call.id,
          type: "function",
          function: { name: call.name, arguments: call.arguments },
        })),
      },
    ];

    for (const call of completedCalls) {
      // An unknown name has no card to render, since events carry only registered
      // names, so the error goes to the model alone.
      const tool = toolsByName.get(call.name);
      if (tool === undefined) {
        messages = [
          ...messages,
          toToolErrorMessage(call.id, `Unknown tool: ${call.name}`),
        ];
        continue;
      }

      const argsOutcome = parseToolArguments(call.arguments);
      const parsed = argsOutcome.ok
        ? tool.inputSchema.safeParse(argsOutcome.value)
        : null;

      yield {
        kind: ToolCompletionEventKind.ToolCall,
        callId: call.id,
        name: tool.name,
        args: argsOutcome.ok
          ? (parsed?.data ?? argsOutcome.value)
          : call.arguments,
      };

      // Bad arguments are kept and replay from history so the model does not repeat
      // them; their shared prefixes let the UI hide them as self-corrections.
      const outcome: ToolExecutionOutcome = !argsOutcome.ok
        ? { text: argsOutcome.failure, truncated: false, isError: true }
        : parsed !== null && !parsed.success
          ? {
              text: `${TOOL_INVALID_ARGUMENTS_PREFIX}${z.prettifyError(parsed.error)}`,
              truncated: false,
              isError: true,
            }
          : await executeTool({
              tool,
              args: parsed?.data,
              context: { callId: call.id },
              maxChars: input.toolResultMaxChars,
            });

      yield {
        kind: ToolCompletionEventKind.ToolResult,
        callId: call.id,
        name: tool.name,
        result: outcome.text,
        truncated: outcome.truncated,
        isError: outcome.isError,
      };

      messages = [
        ...messages,
        outcome.isError
          ? toToolErrorMessage(call.id, outcome.text)
          : {
              role: "tool",
              tool_call_id: call.id,
              content: wrapToolResultForModel({
                name: tool.name,
                result: outcome.text,
              }),
            },
      ];
    }
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Stream a tool-using chat completion on OpenRouter, running tools server-side until
 * the model stops or the budget is spent; OpenRouter handles model fallback.
 */
export async function* runToolCompletion<TName extends string>(
  input: ToolCompletionInput<TName>,
): AsyncGenerator<ToolCompletionEvent<TName>> {
  const toolsByName = new Map<string, ToolDefinition<TName>>(
    input.tools.map((tool) => [tool.name, tool]),
  );
  const toolParams = toChatCompletionTools(input.tools);

  try {
    yield* streamToolTurns({ input, toolsByName, toolParams });
  } catch (error: unknown) {
    // A caller-side abort is a cancel or a departure, not a failure to report;
    // the socket handler maps it to a canceled frame.
    if (error instanceof APIUserAbortError) throw error;
    const message = describeFailure(input.models, error);
    console.error(`[tool-completion] tool loop failed: ${message}`);
    yield { kind: ToolCompletionEventKind.Failed, message };
  }
}
