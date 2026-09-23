import { HARNESS_EVENT_LABEL_MAX_CHARS } from "@/lib/constants/harness";
import { ClaudeAgentToolStatus } from "@/lib/enums/harness";
import { claudeAgentToolResponseSchema } from "@/lib/schemas";
import type { SubagentSessionPatch } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A background agent's result lands at launch, before it has run, so only its id
// and model are trusted; its totals would all read as zero.
/** Read a parent's `Agent` tool result into the child session fields it reports, or null when unrecognised. */
export function toSubagentSessionPatch(
  toolResponse: unknown,
): SubagentSessionPatch | null {
  const parsed = claudeAgentToolResponseSchema.safeParse(toolResponse);
  if (!parsed.success) return null;
  const response = parsed.data;
  const model = response.resolvedModel
    ? response.resolvedModel.slice(0, HARNESS_EVENT_LABEL_MAX_CHARS)
    : null;

  if (response.status === ClaudeAgentToolStatus.AsyncLaunched) {
    return {
      agentId: response.agentId,
      model,
      inputTokens: null,
      outputTokens: null,
      cacheReadTokens: null,
      cacheCreationTokens: null,
      totalDurationMs: null,
    };
  }
  return {
    agentId: response.agentId,
    model,
    inputTokens: response.usage?.input_tokens ?? null,
    outputTokens: response.usage?.output_tokens ?? null,
    cacheReadTokens: response.usage?.cache_read_input_tokens ?? null,
    cacheCreationTokens: response.usage?.cache_creation_input_tokens ?? null,
    totalDurationMs: response.totalDurationMs ?? null,
  };
}
