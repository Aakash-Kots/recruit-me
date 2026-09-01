import type { z } from "zod/v4";
import type { MessageRole, ReasoningEffort } from "@/lib/enums/ai";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One turn in a chat completion request. */
export type CompletionMessage = {
  role: MessageRole;
  content: string;
};

/** Everything one schema-validated completion call needs. */
export type StructuredCompletionInput<TResult> = {
  model: string;
  messages: CompletionMessage[];
  schema: z.ZodType<TResult>;
  /** Names the JSON schema in the request; use snake_case per the stage. */
  schemaName: string;
  reasoningEffort: ReasoningEffort;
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
};
