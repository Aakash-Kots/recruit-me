import type OpenAI from "openai";
import type { z } from "zod/v4";
import type {
  ContentPartType,
  DecisionQuestionType,
  LlmCallStage,
  MessageRole,
  OpenRouterPdfEngine,
  ReasoningEffort,
  ToolCompletionEventKind,
} from "@/lib/enums/ai";
import type {
  OPENROUTER_FREE_PROVIDER_PREFERENCES,
  OPENROUTER_PROVIDER_PREFERENCES,
} from "@/lib/constants/openrouter";
import type { DecisionChoiceAnswer } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One piece of a multi-part user turn. */
export type CompletionContentPart =
  | { type: ContentPartType.Text; text: string }
  | {
      type: ContentPartType.File;
      file: { filename: string; file_data: string };
    };

// Per role rather than one widened `content`: the SDK accepts parts only on a
// user turn, so a shared field would decompose into an unassignable system turn.
/** One turn in a chat completion. */
export type CompletionMessage =
  | { role: MessageRole.System; content: string }
  | { role: MessageRole.Assistant; content: string }
  | { role: MessageRole.User; content: string | CompletionContentPart[] };

/** An OpenRouter request plugin, which the OpenAI SDK's types do not model. */
export type OpenRouterPlugin = {
  id: string;
  pdf?: { engine: OpenRouterPdfEngine };
};

/** A routing block OpenRouter accepts as `provider`; never built inline. */
export type OpenRouterProviderPreferences =
  | typeof OPENROUTER_PROVIDER_PREFERENCES
  | typeof OPENROUTER_FREE_PROVIDER_PREFERENCES;

/** Everything one schema-validated completion call needs. */
export type StructuredCompletionInput<TResult> = {
  model: string;
  messages: CompletionMessage[];
  schema: z.ZodType<TResult>;
  /** Names the JSON schema in the request; use snake_case per the stage. */
  schemaName: string;
  reasoningEffort: ReasoningEffort;
  /** Which pipeline stage this call is for, so its spend is attributable. */
  stage: LlmCallStage;
  plugins?: readonly OpenRouterPlugin[];
  /** The stage fallback's routing block; the ZDR block unless the stage opts into free endpoints. */
  provider?: OpenRouterProviderPreferences;
  /** Tighter than the client ceiling, for a stage someone is sitting and waiting on. */
  timeoutMs?: number;
  // Without this the request outlives its caller: a closed tab aborts the
  // response while the completion keeps running, and keeps billing.
  /** Cancels the request when the caller goes away. */
  signal?: AbortSignal;
};

// Sparse by design: the reranker returns only the documents that survived top_k,
// so an input with no entry here was cut rather than lost.
/** One document the reranker scored, pointing back at its position in the input. */
export type RerankedDocument = {
  /** Index into the documents array the caller passed, not into the response. */
  index: number;
  score: number;
};

/**
 * Parsed result plus serving provenance. Dynamic routing means two calls to the
 * same model ID can be served by different providers, so callers that record a
 * judgement store these alongside it.
 */
export type StructuredCompletionResult<TResult> = {
  data: TResult;
  servingModel: string;
  servingProvider: string | null;
  // A schema refinement can repair a bad response through a correction turn, so
  // without this a model that only complies after being told looks identical to
  // one that complied first time — and costs twice as much.
  /** Which attempt produced this result, counting from one. */
  attemptCount: number;
  // The ledger records this too, but per attempt and with no correlation id, so a
  // caller measuring one call cannot read its own cost back out of the table.
  /** What the successful attempt was billed, as the vendor reported it. */
  usage: OpenRouterUsage;
};

// Null and zero are different answers throughout: null is a vendor reporting no
// accounting for a field, zero is one reporting a genuine miss.
/** The usage an OpenRouter completion reports, beyond what the OpenAI SDK types. */
export type OpenRouterUsage = {
  promptTokens: number;
  completionTokens: number;
  cachedPromptTokens: number | null;
  cacheWriteTokens: number | null;
  /** Null when the response carries no cost, which is not the same as free. */
  costNanoUsd: number | null;
};

/** What an OpenRouter completion, plain or streamed, reported about who served it and at what cost. */
export type OpenRouterCompletionUsage = {
  /** The model that served the call; null when no payload named one. */
  modelId: string | null;
  /** OpenRouter's name for the upstream provider; null when no payload named one. */
  providerSlug: string | null;
  usage: OpenRouterUsage;
};

// An object lets a long question keep its supporting text in named fields, which
// the question then refers to by name in backticks.
/** What a decision model is asked to decide, as prose or as named parts. */
export type DecisionInstructions =
  | string
  | Record<string, string | readonly string[]>;

/** One pick-one question put to a System One decision model. */
export type DecisionChoiceQuestion = {
  type: DecisionQuestionType.Choice;
  instructions: DecisionInstructions;
  /** Every option mapped to what it means; null when its name says enough. */
  criteria: Record<string, string | null>;
};

/** The state a decision model evaluates and the one question it answers. */
export type DecisionRequest = {
  state: string;
  question: DecisionChoiceQuestion;
};

/** A decision request routed to one model and attributed to one stage. */
export type ChoiceDecisionInput = DecisionRequest & {
  model: string;
  stage: LlmCallStage;
};

/** A validated pick, with the model and provider that actually served it. */
export type ChoiceDecisionResult = {
  answer: DecisionChoiceAnswer;
  servingModel: string;
  servingProvider: string | null;
  usage: OpenRouterUsage;
};

/** One vendor call's realized accounting, as the usage ledger stores it. */
export type LlmUsageRecord = OpenRouterUsage & {
  stage: LlmCallStage;
  modelId: string;
  providerSlug: string | null;
};

// The array holds heterogeneous tools, so the stored shape is erased; `defineTool`
// ties each tool's schema to its execute at the definition site. Arguments are
// validated against `inputSchema` by the loop before `execute` is called.
/** What the loop tells a tool about the call it is answering. */
export type ToolExecutionContext = {
  /** The model's id for this call, which the caller's persisted tool row is keyed by. */
  callId: string;
};

/** A tool a chat model may call, named from the caller's own tool enum. */
export type ToolDefinition<TName extends string = string> = {
  name: TName;
  description: string;
  inputSchema: z.ZodType;
  /** Runs over arguments the loop has already validated, returning serialisable data. */
  execute: (input: unknown, context: ToolExecutionContext) => Promise<unknown>;
};

/** The typed definition-site shape `defineTool` erases into a `ToolDefinition`. */
export type DefineToolInput<TName extends string, TInput> = {
  name: TName;
  description: string;
  inputSchema: z.ZodType<TInput>;
  execute: (input: TInput, context: ToolExecutionContext) => Promise<unknown>;
};

/** Messages exchanged with the tool loop, in the OpenAI wire shape (tool turns included). */
export type ToolCompletionMessage =
  OpenAI.Chat.Completions.ChatCompletionMessageParam;

/** Everything one streaming tool-using turn needs. */
export type ToolCompletionInput<TName extends string = string> = {
  /** OpenRouter's fallback chain: the first model leads, the rest take over on a 429 or 5xx. */
  models: readonly string[];
  messages: ToolCompletionMessage[];
  tools: ToolDefinition<TName>[];
  stage: LlmCallStage;
  /** Hard ceiling on model requests in one turn, so a tool loop cannot run forever. */
  maxToolTurns: number;
  /** Serialised tool results longer than this are truncated with a note. */
  toolResultMaxChars: number;
  /** Wall time a single model request may take before it is abandoned. */
  timeoutMs: number;
  /** Aborts the loop and the in-flight request when the caller cancels or leaves. */
  signal: AbortSignal;
};

/** One OpenAI tool call reassembled from its streamed, indexed fragments. */
export type AccumulatedToolCall = {
  id: string;
  name: string;
  arguments: string;
};

/** A single streamed fragment of a tool call, as OpenAI emits them per chunk. */
export type ToolCallDeltaFragment =
  OpenAI.Chat.Completions.ChatCompletionChunk.Choice.Delta.ToolCall;

// Discriminated on `ToolCompletionEventKind`; the socket handler maps each to a
// wire frame. `Delta` is answer text only; a thinking model's scratchpad rides `ReasoningDelta`.
/** One event the streaming tool loop yields. */
export type ToolCompletionEvent<TName extends string = string> =
  | { kind: ToolCompletionEventKind.Delta; text: string }
  | { kind: ToolCompletionEventKind.ReasoningDelta; text: string }
  | { kind: ToolCompletionEventKind.RoundStarted }
  | {
      kind: ToolCompletionEventKind.ToolCall;
      callId: string;
      name: TName;
      /** The validated input, or the raw argument text when it was not valid JSON. */
      args: unknown;
    }
  | {
      kind: ToolCompletionEventKind.ToolResult;
      callId: string;
      name: TName;
      /** The serialised result, already truncated to the caller's cap. */
      result: string;
      truncated: boolean;
      /** The call failed recoverably and `result` is the error the model was shown. */
      isError: boolean;
    }
  | {
      kind: ToolCompletionEventKind.Done;
      usage: OpenRouterUsage;
      servingModel: string;
    }
  | { kind: ToolCompletionEventKind.Failed; message: string };
