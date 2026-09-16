import type OpenAI from "openai";
import { APIUserAbortError } from "openai";
import { z } from "zod/v4";
import { MODEL_UNION_ALPHA } from "@/lib/constants/models";
import { LlmProvider, ToolCompletionEventKind } from "@/lib/enums/ai";
import { RecruiterChatToolName } from "@/lib/enums/recruiter-chat";
import { accumulateToolCallDeltas } from "@/lib/helpers/ai/accumulate-tool-call-deltas";
import { readOpenRouterUsage } from "@/lib/helpers/ai/read-openrouter-usage";
import { toStrictJsonSchema } from "@/lib/helpers/ai/to-strict-json-schema";
import {
  truncateToolResult,
  wrapToolResultForModel,
} from "@/lib/helpers/recruiter-chat/format-tool-result";
import type {
  AccumulatedToolCall,
  ToolCompletionEvent,
  ToolCompletionInput,
  ToolCompletionMessage,
  ToolDefinition,
} from "@/lib/types/ai";
import { gemini } from "@/server/ai/gemini";
import { openrouter } from "@/server/ai/openrouter";
import { recordLlmUsage } from "@/server/observability/record-llm-usage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToolArgumentsOutcome =
  | { ok: true; value: unknown }
  | { ok: false; failure: string };

// The OpenAI-compatible client, the model slug it serves, and the slug stamped on
// the usage ledger — one per provider we will try in order.
type ProviderAttempt = {
  client: OpenAI;
  model: string;
  providerSlug: LlmProvider;
};

type StreamToolTurnsInput = {
  attempt: ProviderAttempt;
  input: ToolCompletionInput;
  toolsByName: Map<RecruiterChatToolName, ToolDefinition>;
  toolParams: OpenAI.Chat.Completions.ChatCompletionTool[];
};

// `usage` is an OpenRouter extension the OpenAI SDK's param type does not know
// about, so the streaming body is typed here and passed as a variable.
type ToolCompletionBody =
  OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming & {
    usage?: { include: boolean };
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
    return { ok: false, failure: "Arguments were not valid JSON" };
  }
}

/** A tool message carrying an error, fed back so the model can correct itself. */
function toToolErrorMessage(
  callId: string,
  message: string,
): ToolCompletionMessage {
  return { role: "tool", tool_call_id: callId, content: message };
}

// Names the provider, model, and HTTP status so a wrong or dead slug is obvious
// in the log and the UI instead of collapsing to a vague "the model call failed".
/** A diagnosable one-line description of a provider attempt's failure. */
function describeProviderFailure(
  attempt: ProviderAttempt,
  error: unknown,
): string {
  const status = (error as { status?: number }).status;
  const reason = error instanceof Error ? error.message : "the model call failed";
  const statusText = typeof status === "number" ? ` (HTTP ${status})` : "";
  return `${attempt.providerSlug} ${attempt.model}${statusText}: ${reason}`;
}

// Google/Gemini leads; union-alpha (OpenRouter) is the fallback, tried only when
// Gemini fails. This inverts the structured stages because union-alpha's tool-calling
// endpoint 429s too often to lead an interactive turn. With no Gemini key the chat
// runs on union-alpha alone.
/** Google/Gemini first (when keyed), then union-alpha (OpenRouter), in attempt order. */
function buildProviderAttempts(primaryModel: string): ProviderAttempt[] {
  const attempts: ProviderAttempt[] = [];
  if (gemini !== null) {
    attempts.push({
      client: gemini,
      model: primaryModel,
      providerSlug: LlmProvider.Gemini,
    });
  }
  attempts.push({
    client: openrouter,
    model: MODEL_UNION_ALPHA,
    providerSlug: LlmProvider.OpenRouter,
  });
  return attempts;
}

// No try/catch here: a failure throws so the caller can fall back to the next
// provider, and a caller-side abort propagates untouched.
/** Stream one provider's tool loop, running tools server-side until it settles. */
async function* streamToolTurns({
  attempt,
  input,
  toolsByName,
  toolParams,
}: StreamToolTurnsInput): AsyncGenerator<ToolCompletionEvent> {
  let messages: ToolCompletionMessage[] = [...input.messages];

  for (let turn = 0; turn < input.maxToolTurns; turn += 1) {
    // The last allowed request drops tools, so the model must answer with what
    // it has rather than call a tool whose result it could never read.
    const isFinalTurn = turn === input.maxToolTurns - 1;

    const body: ToolCompletionBody = {
      model: attempt.model,
      messages,
      stream: true,
      stream_options: { include_usage: true },
      // OpenRouter needs the usage flag to price the call; Gemini reports cost on
      // its own. union-alpha's cloaked endpoint takes no provider-routing block.
      ...(attempt.providerSlug === LlmProvider.OpenRouter
        ? { usage: { include: true } }
        : {}),
      ...(isFinalTurn ? {} : { tools: toolParams, tool_choice: "auto" }),
    };
    const stream = await attempt.client.chat.completions.create(body, {
      signal: input.signal,
      timeout: input.timeoutMs,
    });

    let answerText = "";
    let toolCalls: AccumulatedToolCall[] = [];
    let usageRaw: unknown = null;
    let servingModel = attempt.model;

    for await (const chunk of stream) {
      if (typeof chunk.model === "string" && chunk.model.length > 0) {
        servingModel = chunk.model;
      }
      if (chunk.usage) usageRaw = chunk.usage;
      const delta = chunk.choices[0]?.delta;
      if (delta === undefined) continue;
      // Only user-facing content; a thinking model's `reasoning_content` is not
      // surfaced, so the recruiter sees the answer, never the scratchpad.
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
      providerSlug: attempt.providerSlug,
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
      const tool = toolsByName.get(call.name as RecruiterChatToolName);
      if (tool === undefined) {
        messages = [
          ...messages,
          toToolErrorMessage(call.id, `Unknown tool: ${call.name}`),
        ];
        continue;
      }

      const argsOutcome = parseToolArguments(call.arguments);
      if (!argsOutcome.ok) {
        messages = [
          ...messages,
          toToolErrorMessage(call.id, argsOutcome.failure),
        ];
        continue;
      }

      const parsed = tool.inputSchema.safeParse(argsOutcome.value);
      if (!parsed.success) {
        messages = [
          ...messages,
          toToolErrorMessage(
            call.id,
            `Invalid arguments: ${z.prettifyError(parsed.error)}`,
          ),
        ];
        continue;
      }

      yield {
        kind: ToolCompletionEventKind.ToolCall,
        callId: call.id,
        name: tool.name,
        args: parsed.data,
      };

      const result = await tool.execute(parsed.data);
      const serialised = JSON.stringify(result) ?? "null";
      const { text, truncated } = truncateToolResult(
        serialised,
        input.toolResultMaxChars,
      );

      yield {
        kind: ToolCompletionEventKind.ToolResult,
        callId: call.id,
        name: tool.name,
        result: text,
        truncated,
      };

      messages = [
        ...messages,
        {
          role: "tool",
          tool_call_id: call.id,
          content: wrapToolResultForModel({ name: tool.name, result: text }),
        },
      ];
    }
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Stream a tool-using chat completion, running tools server-side until the model
 * stops or the budget is spent, on Gemini and falling back to union-alpha if it fails.
 */
export async function* runToolCompletion(
  input: ToolCompletionInput,
): AsyncGenerator<ToolCompletionEvent> {
  const toolsByName = new Map<RecruiterChatToolName, ToolDefinition>(
    input.tools.map((tool) => [tool.name, tool]),
  );
  const toolParams = toChatCompletionTools(input.tools);
  const attempts = buildProviderAttempts(input.model);

  for (const [index, attempt] of attempts.entries()) {
    const isLastAttempt = index === attempts.length - 1;
    let hasEmitted = false;

    try {
      for await (const event of streamToolTurns({
        attempt,
        input,
        toolsByName,
        toolParams,
      })) {
        hasEmitted = true;
        yield event;
      }
      return;
    } catch (error: unknown) {
      // A caller-side abort is a cancel or a departure, not a failure to report;
      // the socket handler maps it to a canceled frame.
      if (error instanceof APIUserAbortError) throw error;
      const message = describeProviderFailure(attempt, error);
      console.error(`[assessment-chat] provider attempt failed: ${message}`);
      // Fall back to the next provider only when this attempt failed before
      // streaming anything — once the recruiter has seen output, restarting would
      // duplicate it, so the failure is surfaced instead.
      if (!hasEmitted && !isLastAttempt) continue;
      yield { kind: ToolCompletionEventKind.Failed, message };
      return;
    }
  }
}
