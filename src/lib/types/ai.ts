import type { z } from "zod/v4";
import type {
  ContentPartType,
  LlmCallStage,
  LlmProvider,
  MessageRole,
  OpenRouterPdfEngine,
  ReasoningEffort,
} from "@/lib/enums/ai";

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
  /** Which endpoint serves the call; OpenRouter unless a stage opts out. */
  provider?: LlmProvider;
  plugins?: readonly OpenRouterPlugin[];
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

/** One vendor call's realized accounting, as the usage ledger stores it. */
export type LlmUsageRecord = OpenRouterUsage & {
  stage: LlmCallStage;
  modelId: string;
  providerSlug: string | null;
};

/** Which endpoint and model the workbench prompt judge resolved to for this process. */
export type WorkbenchScoreRouting = {
  provider: LlmProvider;
  model: string;
};
