import {
  CAPTURE_MESSAGE_TEXT_MAX_CHARS,
  CAPTURE_TRANSCRIPT_PAYLOAD_VERSION,
} from "@/lib/constants/capture";
import { CaptureBodyField, CaptureEventKind } from "@/lib/enums/capture";
import {
  ClaudeTranscriptBlockType,
  ClaudeTranscriptLineType,
  ClaudeTranscriptSystemSubtype,
} from "@/lib/enums/harness";
import { correctEventOccurredAt } from "@/lib/helpers/capture/correct-event-occurred-at";
import { toCappedText } from "@/lib/helpers/harness/to-capped-text";
import type { TranscriptCapturePayload } from "@/lib/schemas";
import type {
  CaptureEventBodies,
  CaptureEventInput,
} from "@/lib/types/capture";
import type {
  ClaudeTranscriptBlock,
  ClaudeTranscriptEntry,
} from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToTranscriptCaptureEventsInput = {
  entries: readonly ClaudeTranscriptEntry[];
  /** When the client sent the range, on its own clock. */
  sentAt: Date;
  receivedAt: Date;
  /** The floor for a line's corrected time. */
  scopeStartedAt: Date;
};

type MappedTranscriptLine = {
  kind: CaptureEventKind;
  payload: TranscriptCapturePayload;
  bodies: CaptureEventBodies;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toTextBlocks(blocks: readonly ClaudeTranscriptBlock[]): string[] {
  return blocks.flatMap((block) =>
    block.blockType === ClaudeTranscriptBlockType.Text ? [block.text] : [],
  );
}

// Injected context, compaction summaries and image-only prompts say nothing a
// reader of the turn needs, so they are dropped rather than stored empty.
function toMappedTranscriptLine(
  entry: ClaudeTranscriptEntry,
): MappedTranscriptLine | null {
  const base = {
    parentUuid: entry.parentUuid,
    agentId: entry.agentId,
    isSidechain: entry.isSidechain,
    version: entry.version,
  };
  if (entry.lineType === ClaudeTranscriptLineType.User) {
    const results = entry.blocks.flatMap((block) =>
      block.blockType === ClaudeTranscriptBlockType.ToolResult
        ? [
            {
              toolUseId: block.toolUseId,
              isError: block.isError,
              outputBytes: block.outputBytes,
            },
          ]
        : [],
    );
    if (results.length > 0) {
      return {
        kind: CaptureEventKind.TranscriptToolResults,
        payload: {
          ...base,
          kind: CaptureEventKind.TranscriptToolResults,
          promptId: entry.promptId,
          isToolInterrupted: entry.isToolInterrupted,
          results,
        },
        bodies: {},
      };
    }
    const texts = toTextBlocks(entry.blocks);
    if (
      !entry.isHumanOrigin ||
      entry.isMeta ||
      entry.isCompactSummary ||
      texts.length === 0
    ) {
      return null;
    }
    return {
      kind: CaptureEventKind.TranscriptUserPrompt,
      payload: {
        ...base,
        kind: CaptureEventKind.TranscriptUserPrompt,
        promptId: entry.promptId,
        chars: texts.join("").length,
      },
      bodies: {},
    };
  }
  if (entry.lineType === ClaudeTranscriptLineType.Assistant) {
    if (entry.isApiErrorMessage) {
      return {
        kind: CaptureEventKind.TranscriptApiError,
        payload: {
          ...base,
          kind: CaptureEventKind.TranscriptApiError,
          status: entry.apiErrorStatus,
          connectionCode: null,
          retryAttempt: null,
          maxRetries: null,
          errorType: entry.errorType,
          isFinal: true,
        },
        bodies: {},
      };
    }
    const thinkingChars = entry.blocks.flatMap((block) =>
      block.blockType === ClaudeTranscriptBlockType.Thinking
        ? [block.thinkingChars]
        : [],
    );
    const text = toTextBlocks(entry.blocks).join("\n\n");
    return {
      kind: CaptureEventKind.TranscriptAssistant,
      payload: {
        ...base,
        kind: CaptureEventKind.TranscriptAssistant,
        messageId: entry.messageId,
        requestId: entry.requestId,
        model: entry.model,
        usage: entry.usage,
        toolUses: entry.blocks.flatMap((block) =>
          block.blockType === ClaudeTranscriptBlockType.ToolUse
            ? [{ toolUseId: block.toolUseId, toolName: block.toolName }]
            : [],
        ),
        thinkingBlockCount: thinkingChars.length,
        thinkingChars: thinkingChars.reduce((sum, chars) => sum + chars, 0),
      },
      bodies:
        text.length === 0
          ? {}
          : {
              [CaptureBodyField.AssistantMessage]: toCappedText({
                value: text,
                maxChars: CAPTURE_MESSAGE_TEXT_MAX_CHARS,
              }),
            },
    };
  }
  if (entry.lineType === ClaudeTranscriptLineType.System) {
    if (entry.subtype === ClaudeTranscriptSystemSubtype.CompactBoundary) {
      return {
        kind: CaptureEventKind.TranscriptCompaction,
        payload: {
          ...base,
          kind: CaptureEventKind.TranscriptCompaction,
          trigger: entry.trigger,
          preTokens: entry.preCompactTokens,
        },
        bodies: {},
      };
    }
    return {
      kind: CaptureEventKind.TranscriptApiError,
      payload: {
        ...base,
        kind: CaptureEventKind.TranscriptApiError,
        status: entry.httpStatus,
        connectionCode: entry.connectionCode,
        retryAttempt: entry.retryAttempt,
        maxRetries: entry.maxRetries,
        errorType: null,
        isFinal: false,
      },
      bodies: {},
    };
  }
  return {
    kind: CaptureEventKind.TranscriptQueuedCommand,
    payload: {
      ...base,
      kind: CaptureEventKind.TranscriptQueuedCommand,
      commandMode: entry.commandMode,
      chars: toTextBlocks(entry.blocks).join("").length,
    },
    bodies: {},
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A line's uuid is its seq, so a range the client re-sends after a lost answer
// lands on the same events and appends nothing.
/** Turn parsed Claude Code transcript lines into raw capture events, keeping sizes and ids but never prompt or tool output text. */
export function toTranscriptCaptureEvents({
  entries,
  sentAt,
  receivedAt,
  scopeStartedAt,
}: ToTranscriptCaptureEventsInput): CaptureEventInput[] {
  return entries.flatMap((entry) => {
    const mapped = toMappedTranscriptLine(entry);
    if (entry.uuid === null || mapped === null) return [];
    const emitterOccurredAt =
      entry.timestamp === null ? null : new Date(entry.timestamp);
    const hasEmitterTime =
      emitterOccurredAt !== null && !Number.isNaN(emitterOccurredAt.getTime());
    return [
      {
        seq: entry.uuid,
        kind: mapped.kind,
        payloadVersion: CAPTURE_TRANSCRIPT_PAYLOAD_VERSION,
        payload: mapped.payload,
        bodies: mapped.bodies,
        emitterOccurredAt: hasEmitterTime ? emitterOccurredAt : null,
        sentAt,
        receivedAt,
        occurredAt: hasEmitterTime
          ? correctEventOccurredAt({
              occurredAt: emitterOccurredAt,
              sentAt,
              receivedAt,
              acceptedAt: scopeStartedAt,
            })
          : receivedAt,
      },
    ];
  });
}
