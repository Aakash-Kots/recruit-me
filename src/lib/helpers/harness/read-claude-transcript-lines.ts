import {
  ClaudeCompactTrigger,
  ClaudeQueuedCommandMode,
  ClaudeTranscriptAttachmentType,
  ClaudeTranscriptBlockType,
  ClaudeTranscriptLineType,
  ClaudeTranscriptOriginKind,
  ClaudeTranscriptSystemSubtype,
} from "@/lib/enums/harness";
import { readStringField } from "@/lib/helpers/common/read-string-field";
import {
  readFiniteNumber,
  readRecord,
} from "@/lib/helpers/common/read-unknown-field";
import type {
  ClaudeTranscriptBlock,
  ClaudeTranscriptEntry,
  ClaudeTranscriptLineContext,
  ClaudeTranscriptUsage,
  ReadClaudeTranscriptLinesInput,
} from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const UTF8 = new TextEncoder();

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

function toCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : 0;
}

function parseLine(raw: string): Record<string, unknown> | null {
  try {
    return asRecord(JSON.parse(raw));
  } catch {
    return null;
  }
}

// Older transcripts carried only `message.role`, so it stands in for a missing
// or unrecognised line type.
function resolveLineType(
  line: Record<string, unknown>,
): ClaudeTranscriptLineType | null {
  const known = Object.values(ClaudeTranscriptLineType).find(
    (lineType) => lineType === line.type,
  );
  if (known !== undefined) return known;
  const role = asRecord(line.message)?.role;
  if (role === ClaudeTranscriptLineType.User) return ClaudeTranscriptLineType.User;
  if (role === ClaudeTranscriptLineType.Assistant) {
    return ClaudeTranscriptLineType.Assistant;
  }
  return null;
}

function readLineContext(
  line: Record<string, unknown>,
): ClaudeTranscriptLineContext {
  return {
    version: readStringField(line, "version"),
    timestamp: readStringField(line, "timestamp"),
    uuid: readStringField(line, "uuid"),
    parentUuid: readStringField(line, "parentUuid"),
    cwd: readStringField(line, "cwd"),
    gitBranch: readStringField(line, "gitBranch"),
    entrypoint: readStringField(line, "entrypoint"),
    isSidechain: line.isSidechain === true,
    agentId: readStringField(line, "agentId"),
  };
}

function toByteLength(value: unknown): number {
  if (value === undefined || value === null) return 0;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return UTF8.encode(text).length;
}

function toBlock(value: unknown): ClaudeTranscriptBlock[] {
  const block = asRecord(value);
  if (block === null) return [];
  switch (block.type) {
    case ClaudeTranscriptBlockType.Text:
      return typeof block.text === "string"
        ? [{ blockType: ClaudeTranscriptBlockType.Text, text: block.text }]
        : [];
    case ClaudeTranscriptBlockType.Image:
      return [{ blockType: ClaudeTranscriptBlockType.Image }];
    case ClaudeTranscriptBlockType.Thinking:
      return [
        {
          blockType: ClaudeTranscriptBlockType.Thinking,
          thinkingChars:
            typeof block.thinking === "string" ? block.thinking.length : 0,
        },
      ];
    case ClaudeTranscriptBlockType.ToolUse:
      return [
        {
          blockType: ClaudeTranscriptBlockType.ToolUse,
          toolUseId: readStringField(block, "id") ?? "",
          toolName: readStringField(block, "name") ?? "",
          input: block.input,
        },
      ];
    case ClaudeTranscriptBlockType.ToolResult:
      return [
        {
          blockType: ClaudeTranscriptBlockType.ToolResult,
          toolUseId: readStringField(block, "tool_use_id") ?? "",
          isError: block.is_error === true,
          outputBytes: toByteLength(block.content),
        },
      ];
    default:
      return [];
  }
}

// Message content is either a plain string or an array of typed blocks; a
// string becomes one text block so readers handle a single shape.
function readBlocks(content: unknown): ClaudeTranscriptBlock[] {
  if (typeof content === "string") {
    return [{ blockType: ClaudeTranscriptBlockType.Text, text: content }];
  }
  return Array.isArray(content) ? content.flatMap(toBlock) : [];
}

function readMessageContent(line: Record<string, unknown>): unknown {
  return asRecord(line.message)?.content ?? line.content;
}

function readUsage(line: Record<string, unknown>): ClaudeTranscriptUsage | null {
  const usage = asRecord(asRecord(line.message)?.usage) ?? asRecord(line.usage);
  if (usage === null) return null;
  return {
    inputTokens: toCount(usage.input_tokens),
    outputTokens: toCount(usage.output_tokens),
    cacheReadInputTokens: toCount(usage.cache_read_input_tokens),
    cacheCreationInputTokens: toCount(usage.cache_creation_input_tokens),
  };
}

function toSystemEntry(
  line: Record<string, unknown>,
  context: ClaudeTranscriptLineContext,
): ClaudeTranscriptEntry | null {
  switch (line.subtype) {
    case ClaudeTranscriptSystemSubtype.CompactBoundary: {
      const metadata = readRecord(line, "compactMetadata");
      const preCompactTokens = toCount(readRecord(metadata, "preTokens"));
      return {
        ...context,
        lineType: ClaudeTranscriptLineType.System,
        subtype: ClaudeTranscriptSystemSubtype.CompactBoundary,
        trigger:
          Object.values(ClaudeCompactTrigger).find(
            (trigger) => trigger === readRecord(metadata, "trigger"),
          ) ?? null,
        preCompactTokens: preCompactTokens > 0 ? preCompactTokens : null,
      };
    }
    case ClaudeTranscriptSystemSubtype.ApiError: {
      const error = readRecord(line, "error");
      return {
        ...context,
        lineType: ClaudeTranscriptLineType.System,
        subtype: ClaudeTranscriptSystemSubtype.ApiError,
        httpStatus: readFiniteNumber(error, "status"),
        connectionCode: readStringField(readRecord(error, "connection"), "code"),
        retryAttempt: readFiniteNumber(line, "retryAttempt"),
        maxRetries: readFiniteNumber(line, "maxRetries"),
      };
    }
    default:
      return null;
  }
}

function toQueuedCommandEntry(
  line: Record<string, unknown>,
  context: ClaudeTranscriptLineContext,
): ClaudeTranscriptEntry | null {
  const attachment = readRecord(line, "attachment");
  if (readRecord(attachment, "type") !== ClaudeTranscriptAttachmentType.QueuedCommand) {
    return null;
  }
  return {
    ...context,
    lineType: ClaudeTranscriptLineType.Attachment,
    attachmentType: ClaudeTranscriptAttachmentType.QueuedCommand,
    commandMode:
      Object.values(ClaudeQueuedCommandMode).find(
        (mode) => mode === readRecord(attachment, "commandMode"),
      ) ?? null,
    blocks: readBlocks(readRecord(attachment, "prompt")),
  };
}

function toEntry(line: Record<string, unknown>): ClaudeTranscriptEntry | null {
  const lineType = resolveLineType(line);
  if (lineType === null) return null;
  const context = readLineContext(line);

  switch (lineType) {
    case ClaudeTranscriptLineType.User: {
      const origin = asRecord(line.origin);
      return {
        ...context,
        lineType,
        blocks: readBlocks(readMessageContent(line)),
        isMeta: line.isMeta === true,
        isCompactSummary: line.isCompactSummary === true,
        isHumanOrigin:
          origin === null || origin.kind === ClaudeTranscriptOriginKind.Human,
        isToolInterrupted: readRecord(line.toolUseResult, "interrupted") === true,
      };
    }
    case ClaudeTranscriptLineType.Assistant: {
      const message = asRecord(line.message);
      return {
        ...context,
        lineType,
        blocks: readBlocks(readMessageContent(line)),
        messageId: readStringField(message, "id"),
        requestId: readStringField(line, "requestId"),
        model: readStringField(message, "model"),
        usage: readUsage(line),
        costUsd: readFiniteNumber(line, "costUSD") ?? 0,
        isApiErrorMessage: line.isApiErrorMessage === true,
        errorType: readStringField(line, "error"),
      };
    }
    case ClaudeTranscriptLineType.System:
      return toSystemEntry(line, context);
    case ClaudeTranscriptLineType.Attachment:
      return toQueuedCommandEntry(line, context);
    case ClaudeTranscriptLineType.AiTitle: {
      const title = readStringField(line, "aiTitle");
      return title === null ? null : { ...context, lineType, title };
    }
  }
}

// /////////////////////////////////////////////
/* Parser */
// /////////////////////////////////////////////

// Pure and line-local: each entry comes from exactly one line, and a line that
// fails to parse or has an unknown shape is skipped rather than thrown on.
/** Parse complete JSONL transcript lines into typed entries; unknown shapes are skipped. */
export function readClaudeTranscriptLines({
  lines,
}: ReadClaudeTranscriptLinesInput): ClaudeTranscriptEntry[] {
  return lines.flatMap((raw) => {
    if (raw.trim() === "") return [];
    const line = parseLine(raw);
    const entry = line === null ? null : toEntry(line);
    return entry === null ? [] : [entry];
  });
}
