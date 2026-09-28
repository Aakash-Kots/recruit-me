import { EventSourceParserStream } from "eventsource-parser/stream";
import { readOpenRouterCompletionUsage } from "@/lib/helpers/ai/read-openrouter-completion-usage";
import { recordEvalRunModelUsage } from "@/server/services/assessment-evals/record-eval-run-model-usage";
import type {
  MeterProxiedStreamInput,
  RecordProxiedCompletionInput,
} from "../../types/eval-model-proxy";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Bill one forwarded completion to its run, from the payloads OpenRouter returned. */
export async function recordProxiedCompletion({
  evalRun,
  requestedModel,
  payloads,
}: RecordProxiedCompletionInput): Promise<void> {
  const completion = readOpenRouterCompletionUsage(payloads);
  await recordEvalRunModelUsage({
    runId: evalRun.runId,
    attempt: evalRun.attempt,
    modelId: completion.modelId ?? requestedModel,
    providerSlug: completion.providerSlug,
    usage: completion.usage,
  });
}

// A client that hangs up mid-stream aborts the upstream fetch, which errors this
// branch; whatever arrived is still billed, so the call is never lost.
/** Drain the metering half of a teed SSE stream, then bill the completion once. */
export async function meterProxiedStream({
  stream,
  ...attribution
}: MeterProxiedStreamInput): Promise<void> {
  const reader = stream
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new EventSourceParserStream())
    .getReader();
  const payloads: string[] = [];

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      payloads.push(value.data);
    }
  } catch (error) {
    console.warn(
      `[eval-model-proxy] stream for run ${attribution.evalRun.runId} ended early:`,
      error,
    );
  }

  await recordProxiedCompletion({ ...attribution, payloads });
}
