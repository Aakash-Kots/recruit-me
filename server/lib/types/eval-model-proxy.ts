import type { AuthenticatedEvalRun } from "@/lib/types/assessment-evals";
import type { OpenAiErrorType } from "../enums/eval-model-proxy";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** An OpenAI-shaped error body, which is what the eval model proxy's clients parse. */
export type OpenAiErrorBody = {
  error: {
    message: string;
    type: OpenAiErrorType;
    code: string;
  };
};

/** One forwarded completion's JSON payloads, attributed to the run that made it. */
export type RecordProxiedCompletionInput = {
  evalRun: AuthenticatedEvalRun;
  /** Stands in for the serving model when no payload named one. */
  requestedModel: string;
  payloads: readonly string[];
};

/** A streamed completion's metering branch, attributed to the run that made it. */
export type MeterProxiedStreamInput = Omit<RecordProxiedCompletionInput, "payloads"> & {
  // BufferSource, not Uint8Array, is what TextDecoderStream's writable side is typed to accept.
  stream: ReadableStream<BufferSource>;
};
