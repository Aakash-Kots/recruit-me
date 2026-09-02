import type { z } from "zod/v4";
import type {
  ContentPartType,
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
  promptTokens: number;
  // Null and zero are different answers: null is a provider that reports no cache
  // accounting at all, zero is one that reports a miss. A stage that re-sends a
  // rubric on every call needs to tell those apart before trusting the cache.
  /** Prompt tokens served from the provider's cached prefix. */
  cachedPromptTokens: number | null;
};
