import type { AnthropicErrorType } from "@/lib/enums/ai";
import type { AuthenticatedEvalRun } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** An Anthropic-shaped error body, which is what the eval model proxy's clients parse. */
export type AnthropicErrorBody = {
  type: "error";
  error: {
    type: AnthropicErrorType;
    message: string;
  };
};

/** One forwarded message's JSON payloads, attributed to the run that made it. */
export type RecordProxiedCompletionInput = {
  evalRun: AuthenticatedEvalRun;
  /** Stands in for the serving model when no payload named one. */
  requestedModel: string;
  payloads: readonly string[];
};

/** A streamed message's metering branch, attributed to the run that made it. */
export type MeterProxiedStreamInput = Omit<
  RecordProxiedCompletionInput,
  "payloads"
> & {
  // BufferSource, not Uint8Array, is what TextDecoderStream's writable side is typed to accept.
  stream: ReadableStream<BufferSource>;
};
