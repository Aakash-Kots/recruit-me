import {
  AgentMessageRole,
  AgentTranscriptEntryKind,
  AssessmentSessionEventKind,
} from "@/lib/enums/workbench";
import { redactSecrets } from "@/lib/helpers/workbench/redact-secrets";
import type { AgentTranscriptEntryInput } from "@/lib/schemas";
import type { MappedClaudeHookEvent } from "@/lib/types/harness";
import type { TurnEnrichment } from "./read-turn-enrichment.ts";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Intermediate assistant messages get isPartial:true so a viewer knows the final
// row is the complete reply; the text is redacted, since it came off disk.
function toIntermediateRows(
  texts: readonly string[],
  agentSessionId: string,
  occurredAt: string,
): AgentTranscriptEntryInput[] {
  return texts.map((text, ordinal) => ({
    agentSessionId,
    ordinal,
    role: AgentMessageRole.Assistant,
    occurredAt,
    entry: {
      kind: AgentTranscriptEntryKind.AssistantText,
      text: redactSecrets(text),
      isPartial: true,
    },
  }));
}

// /////////////////////////////////////////////
/* Enricher */
// /////////////////////////////////////////////

// The mapper leaves a Stop's token fields zero because a hook carries none; this
// folds in the usage read from the transcript and prepends the intermediate
// replies, keeping ordinals local and contiguous for the caller to offset.
/** Merge one turn's transcript enrichment into the mapper's Stop output. */
export function enrichStopMapping(
  mapped: MappedClaudeHookEvent,
  enrichment: TurnEnrichment,
): MappedClaudeHookEvent {
  const first = mapped.transcriptEntries[0];
  if (first === undefined) return mapped;

  const intermediates = toIntermediateRows(
    enrichment.intermediateTexts,
    first.agentSessionId,
    first.occurredAt,
  );
  const shift = intermediates.length;

  const shifted = mapped.transcriptEntries.map((entry) => {
    const ordinal = entry.ordinal + shift;
    if (entry.entry.kind === AgentTranscriptEntryKind.TurnResult) {
      return {
        ...entry,
        ordinal,
        entry: {
          ...entry.entry,
          inputTokens: enrichment.inputTokens,
          outputTokens: enrichment.outputTokens,
          reportedCostNanoUsd: enrichment.reportedCostNanoUsd,
        },
      };
    }
    return { ...entry, ordinal };
  });

  const sessionEvents = mapped.sessionEvents.map((event) =>
    event.kind === AssessmentSessionEventKind.AgentTurnCompleted
      ? {
          ...event,
          payload: {
            ...event.payload,
            inputTokens: enrichment.inputTokens,
            outputTokens: enrichment.outputTokens,
            reportedCostNanoUsd: enrichment.reportedCostNanoUsd,
          },
        }
      : event,
  );

  return {
    sessionEvents,
    transcriptEntries: [...intermediates, ...shifted],
    closesSession: mapped.closesSession,
  };
}
