import {
  AGENTIC_ASSISTANT_TEXT_MAX_CHARS,
  AGENTIC_BASH_COMMAND_MAX_CHARS,
  AGENTIC_CONDENSED_FORMAT_VERSION,
  AGENTIC_PROMPT_TEXT_MAX_CHARS,
  AGENTIC_RECORD_LABEL_MAX_CHARS,
  AGENTIC_RECORD_PATH_MAX_CHARS,
  AGENTIC_SESSION_TITLE_MAX_CHARS,
  AGENTIC_TOOL_INPUT_SHAPE_MAX_KEYS,
  AGENTIC_TOOL_TEXT_MAX_CHARS,
} from "@/lib/constants/agentic-profile";
import {
  AgenticCondensedRecordKind,
  AgenticJsonValueType,
} from "@/lib/enums/agentic-profile";
import {
  ClaudeQueuedCommandMode,
  ClaudeTranscriptBlockType,
  ClaudeTranscriptLineType,
  ClaudeTranscriptSystemSubtype,
} from "@/lib/enums/harness";
import { WorkbenchToolKind } from "@/lib/enums/workbench";
import { toAgenticDisplayPath } from "@/lib/helpers/agentic-profile/to-agentic-display-path";
import { readFiniteNumber } from "@/lib/helpers/common/read-unknown-field";
import { readStringField } from "@/lib/helpers/common/read-string-field";
import { readClaudeTranscriptLines } from "@/lib/helpers/harness/read-claude-transcript-lines";
import { classifyClaudeTool } from "@/lib/helpers/workbench/classify-claude-tool";
import { redactSecrets } from "@/lib/helpers/workbench/redact-secrets";
import type {
  CondensedRecord,
  CondensedToolDetail,
} from "@/lib/schemas";
import type {
  AgenticDisplayPath,
  CondenseClaudeTranscriptInput,
  CondensedTranscript,
} from "@/lib/types/agentic-profile";
import type {
  ClaudeTranscriptAssistantEntry,
  ClaudeTranscriptBlock,
  ClaudeTranscriptEntry,
  ClaudeTranscriptLineContext,
  ClaudeTranscriptUserEntry,
} from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The machine paths every kept string and path is made relative to. */
type CondenseContext = {
  projectRoot: string;
  homeDir: string;
};

/** The fields every condensed record carries, whatever its kind. */
type CondensedRecordBase = Pick<CondensedRecord, "v" | "ts" | "uuid" | "parentUuid">;

/** Kept free text after redaction and capping. */
type CondensedText = {
  text: string;
  chars: number;
  truncated: boolean;
};

/** The typed part of a human prompt, once injected context is stripped. */
type PromptParts = {
  text: string;
  slashCommand: string | null;
  imageCount: number;
};

/** One prompt line's blocks and where they came from. */
type ToPromptRecordsInput = {
  entry: ClaudeTranscriptLineContext;
  blocks: readonly ClaudeTranscriptBlock[];
  queued: boolean;
  context: CondenseContext;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const UTF8 = new TextEncoder();

// The final failure Claude Code writes when retries run out carries this model.
const SYNTHETIC_MODEL = "<synthetic>";

// Elements a harness or IDE splices into text: Conductor's instructions,
// reminders (which replies sometimes echo), and IDE selections quoting files.
const INJECTED_CONTEXT_ELEMENT =
  /<(system_instruction|system-reminder|ide_opened_file|ide_selection)>[\s\S]*?<\/\1>/g;

// A human-origin line opening with one of these is command or task output
// Claude Code recorded, not something typed.
const NON_PROMPT_OPENING_TAG =
  /^<(local-command-stdout|local-command-stderr|local-command-caveat|task-notification|bash-stdout|bash-stderr)>/;

const SLASH_COMMAND_NAME = /<command-name>([\s\S]*?)<\/command-name>/;
const SLASH_COMMAND_ARGS = /<command-args>([\s\S]*?)<\/command-args>/;

const INTERRUPT_MARKER = "[Request interrupted by user";
const INTERRUPT_FOR_TOOL_USE_MARKER = "[Request interrupted by user for tool use";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Slicing can split a surrogate pair; toWellFormed repairs the dangling half.
function capText(text: string, maxChars: number): string {
  return text.length > maxChars ? text.slice(0, maxChars).toWellFormed() : text;
}

// A home path inside a command (`cd /Users/alex/…`) would name the user.
function replaceHomeDir(text: string, homeDir: string): string {
  const trimmedHome = homeDir.replace(/\/+$/, "");
  if (trimmedHome === "") return text;
  const escaped = trimmedHome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`${escaped}(?=/|$|[^\\w.-])`, "g"), "~");
}

function condenseText(
  raw: string,
  maxChars: number,
  context: CondenseContext,
): CondensedText {
  const scrubbed = replaceHomeDir(redactSecrets(raw), context.homeDir);
  return {
    text: capText(scrubbed, maxChars),
    chars: raw.length,
    truncated: scrubbed.length > maxChars,
  };
}

function toLabel(value: string | null): string | null {
  return value === null ? null : capText(value, AGENTIC_RECORD_LABEL_MAX_CHARS);
}

function toCountOrNull(value: number | null): number | null {
  return value !== null && Number.isInteger(value) && value >= 0 ? value : null;
}

function countLines(text: string | null): number {
  return text === null || text === "" ? 0 : text.split("\n").length;
}

function toBase(entry: ClaudeTranscriptLineContext): CondensedRecordBase {
  return {
    v: AGENTIC_CONDENSED_FORMAT_VERSION,
    ts: toLabel(entry.timestamp),
    uuid: toLabel(entry.uuid),
    parentUuid: toLabel(entry.parentUuid),
  };
}

function toDisplayPath(
  path: string,
  context: CondenseContext,
): AgenticDisplayPath {
  const display = toAgenticDisplayPath({ path, ...context });
  return {
    path: capText(display.path, AGENTIC_RECORD_PATH_MAX_CHARS),
    sensitive: display.sensitive,
  };
}

function toJsonValueType(value: unknown): AgenticJsonValueType {
  if (value === null || value === undefined) return AgenticJsonValueType.Null;
  if (Array.isArray(value)) return AgenticJsonValueType.Array;
  switch (typeof value) {
    case "string":
      return AgenticJsonValueType.String;
    case "number":
      return AgenticJsonValueType.Number;
    case "boolean":
      return AgenticJsonValueType.Boolean;
    default:
      return AgenticJsonValueType.Object;
  }
}

// Kind and capped strings come from the shared classifier; counts, offsets and
// input keys come from the raw input, which the classifier drops or caps first.
function toToolDetail(
  toolName: string,
  input: unknown,
  context: CondenseContext,
): CondensedToolDetail {
  const detail = classifyClaudeTool({ toolName, input });
  switch (detail.toolKind) {
    case WorkbenchToolKind.FileEdit:
      return {
        toolKind: WorkbenchToolKind.FileEdit,
        ...toDisplayPath(detail.path, context),
        oldLines: countLines(readStringField(input, "old_string")),
        newLines: countLines(readStringField(input, "new_string")),
      };
    case WorkbenchToolKind.FileWrite:
      return {
        toolKind: WorkbenchToolKind.FileWrite,
        ...toDisplayPath(detail.path, context),
        lineCount: detail.lineCount,
      };
    case WorkbenchToolKind.FileRead:
      return {
        toolKind: WorkbenchToolKind.FileRead,
        ...toDisplayPath(detail.path, context),
        offset: toCountOrNull(readFiniteNumber(input, "offset")),
        limit: toCountOrNull(readFiniteNumber(input, "limit")),
      };
    case WorkbenchToolKind.Bash: {
      const command = condenseText(
        detail.command,
        AGENTIC_BASH_COMMAND_MAX_CHARS,
        context,
      );
      return {
        toolKind: WorkbenchToolKind.Bash,
        command: command.text,
        truncated: command.truncated,
        description:
          detail.description === null
            ? null
            : condenseText(detail.description, AGENTIC_TOOL_TEXT_MAX_CHARS, context)
                .text,
      };
    }
    case WorkbenchToolKind.Search: {
      const path =
        detail.path === null ? null : toDisplayPath(detail.path, context);
      return {
        toolKind: WorkbenchToolKind.Search,
        pattern: condenseText(detail.pattern, AGENTIC_TOOL_TEXT_MAX_CHARS, context)
          .text,
        path: path?.path ?? null,
        sensitive: path?.sensitive ?? false,
      };
    }
    case WorkbenchToolKind.Other: {
      const entries =
        typeof input === "object" && input !== null && !Array.isArray(input)
          ? Object.entries(input)
          : [];
      return {
        toolKind: WorkbenchToolKind.Other,
        inputShape: Object.fromEntries(
          entries
            .slice(0, AGENTIC_TOOL_INPUT_SHAPE_MAX_KEYS)
            .map(([key, value]) => [
              capText(key, AGENTIC_RECORD_LABEL_MAX_CHARS),
              toJsonValueType(value),
            ]),
        ),
      };
    }
  }
}

function readPromptParts(blocks: readonly ClaudeTranscriptBlock[]): PromptParts | null {
  const typed = blocks
    .flatMap((block) =>
      block.blockType === ClaudeTranscriptBlockType.Text ? [block.text] : [],
    )
    .join("\n")
    .replace(INJECTED_CONTEXT_ELEMENT, "")
    .trim();
  const imageCount = blocks.filter(
    (block) => block.blockType === ClaudeTranscriptBlockType.Image,
  ).length;
  if (NON_PROMPT_OPENING_TAG.test(typed)) return null;

  const slashCommand = SLASH_COMMAND_NAME.exec(typed)?.[1]?.trim() ?? null;
  if (slashCommand !== null) {
    const args = SLASH_COMMAND_ARGS.exec(typed)?.[1]?.trim() ?? "";
    return { text: args, slashCommand, imageCount };
  }
  if (typed === "" && imageCount === 0) return null;
  return { text: typed, slashCommand: null, imageCount };
}

function toSessionMeta(
  entry: ClaudeTranscriptLineContext,
  context: CondenseContext,
): CondensedRecord {
  return {
    ...toBase(entry),
    kind: AgenticCondensedRecordKind.SessionMeta,
    version: toLabel(entry.version),
    gitBranch: toLabel(entry.gitBranch),
    cwd: entry.cwd === null ? null : toDisplayPath(entry.cwd, context).path,
    isSidechain: entry.isSidechain,
    agentId: toLabel(entry.agentId),
    entrypoint: toLabel(entry.entrypoint),
  };
}

// A prompt record is always preceded by its line's session metadata, so any
// range that holds a prompt also says which version and branch it ran under.
function toPromptRecords({
  entry,
  blocks,
  queued,
  context,
}: ToPromptRecordsInput): CondensedRecord[] {
  const parts = readPromptParts(blocks);
  if (parts === null) return [];
  if (parts.slashCommand === null && parts.text.startsWith(INTERRUPT_MARKER)) {
    return [
      {
        ...toBase(entry),
        kind: AgenticCondensedRecordKind.UserInterrupt,
        duringToolUse: parts.text.startsWith(INTERRUPT_FOR_TOOL_USE_MARKER),
      },
    ];
  }
  const prompt = condenseText(parts.text, AGENTIC_PROMPT_TEXT_MAX_CHARS, context);
  return [
    toSessionMeta(entry, context),
    {
      ...toBase(entry),
      kind: AgenticCondensedRecordKind.UserPrompt,
      text: prompt.text,
      chars: prompt.chars,
      truncated: prompt.truncated,
      imageCount: parts.imageCount,
      slashCommand: toLabel(parts.slashCommand),
      queued,
    },
  ];
}

// Tool results always count; typed text only from a line the human wrote, which
// excludes meta lines, compaction summaries and Claude Code's own injections.
function toUserRecords(
  entry: ClaudeTranscriptUserEntry,
  context: CondenseContext,
): CondensedRecord[] {
  const results: CondensedRecord[] = entry.blocks.flatMap((block) =>
    block.blockType === ClaudeTranscriptBlockType.ToolResult
      ? [
          {
            ...toBase(entry),
            kind: AgenticCondensedRecordKind.ToolResult,
            toolUseId: capText(block.toolUseId, AGENTIC_RECORD_LABEL_MAX_CHARS),
            isError: block.isError,
            outputBytes: block.outputBytes,
            interrupted: entry.isToolInterrupted,
          },
        ]
      : [],
  );
  const typed =
    entry.isMeta || entry.isCompactSummary || !entry.isHumanOrigin
      ? []
      : toPromptRecords({ entry, blocks: entry.blocks, queued: false, context });
  return [...results, ...typed];
}

function toAssistantBlockRecord(
  entry: ClaudeTranscriptAssistantEntry,
  block: ClaudeTranscriptBlock,
  context: CondenseContext,
): CondensedRecord[] {
  switch (block.blockType) {
    case ClaudeTranscriptBlockType.Text: {
      const reply = block.text.replace(INJECTED_CONTEXT_ELEMENT, "").trim();
      if (reply === "") return [];
      const text = condenseText(reply, AGENTIC_ASSISTANT_TEXT_MAX_CHARS, context);
      return [{ ...toBase(entry), kind: AgenticCondensedRecordKind.AssistantText, ...text }];
    }
    case ClaudeTranscriptBlockType.Thinking:
      return [
        {
          ...toBase(entry),
          kind: AgenticCondensedRecordKind.Thinking,
          chars: block.thinkingChars,
        },
      ];
    case ClaudeTranscriptBlockType.ToolUse:
      return [
        {
          ...toBase(entry),
          kind: AgenticCondensedRecordKind.ToolUse,
          toolUseId: capText(block.toolUseId, AGENTIC_RECORD_LABEL_MAX_CHARS),
          toolName: capText(block.toolName, AGENTIC_RECORD_LABEL_MAX_CHARS),
          detail: toToolDetail(block.toolName, block.input, context),
        },
      ];
    default:
      return [];
  }
}

// Claude Code writes one line per content block, each repeating the message's
// usage; every line emits it so condensing stays line-local, and readers dedupe.
function toAssistantRecords(
  entry: ClaudeTranscriptAssistantEntry,
  context: CondenseContext,
): CondensedRecord[] {
  if (entry.isApiErrorMessage) {
    return [
      {
        ...toBase(entry),
        kind: AgenticCondensedRecordKind.ApiError,
        terminal: true,
        errorType: toLabel(entry.errorType),
        httpStatus: null,
        connectionCode: null,
        retryAttempt: null,
        maxRetries: null,
      },
    ];
  }
  const blocks = entry.blocks.flatMap((block) =>
    toAssistantBlockRecord(entry, block, context),
  );
  if (entry.usage === null || entry.model === SYNTHETIC_MODEL) return blocks;
  return [
    ...blocks,
    {
      ...toBase(entry),
      kind: AgenticCondensedRecordKind.Usage,
      messageId: toLabel(entry.messageId),
      requestId: toLabel(entry.requestId),
      model: toLabel(entry.model),
      ...entry.usage,
    },
  ];
}

function toRecords(
  entry: ClaudeTranscriptEntry,
  context: CondenseContext,
): CondensedRecord[] {
  switch (entry.lineType) {
    case ClaudeTranscriptLineType.User:
      return toUserRecords(entry, context);
    case ClaudeTranscriptLineType.Assistant:
      return toAssistantRecords(entry, context);
    case ClaudeTranscriptLineType.System:
      return entry.subtype === ClaudeTranscriptSystemSubtype.CompactBoundary
        ? [
            {
              ...toBase(entry),
              kind: AgenticCondensedRecordKind.Compaction,
              trigger: entry.trigger,
              preTokens: entry.preCompactTokens,
            },
          ]
        : [
            {
              ...toBase(entry),
              kind: AgenticCondensedRecordKind.ApiError,
              terminal: false,
              errorType: null,
              httpStatus: toCountOrNull(entry.httpStatus),
              connectionCode: toLabel(entry.connectionCode),
              retryAttempt: toCountOrNull(entry.retryAttempt),
              maxRetries: toCountOrNull(entry.maxRetries),
            },
          ];
    // A prompt typed while the agent is mid-turn is written only as a queued
    // command, never as a user line.
    case ClaudeTranscriptLineType.Attachment:
      return entry.commandMode === ClaudeQueuedCommandMode.Prompt
        ? toPromptRecords({ entry, blocks: entry.blocks, queued: true, context })
        : [];
    case ClaudeTranscriptLineType.AiTitle:
      return [
        {
          ...toBase(entry),
          kind: AgenticCondensedRecordKind.SessionTitle,
          title: condenseText(entry.title, AGENTIC_SESSION_TITLE_MAX_CHARS, context)
            .text,
        },
      ];
  }
}

// /////////////////////////////////////////////
/* Condenser */
// /////////////////////////////////////////////

// Line-local: every record comes from one line and no state crosses lines, so
// condensing A then B yields exactly the records of condensing A + B.
/** Condense raw transcript text read from a source offset into format-v1 records and the bytes consumed. */
export function condenseClaudeTranscript({
  chunk,
  projectRoot,
  homeDir,
}: CondenseClaudeTranscriptInput): CondensedTranscript {
  const consumed = chunk.slice(0, chunk.lastIndexOf("\n") + 1);
  const entries = readClaudeTranscriptLines({ lines: consumed.split("\n") });
  const context = { projectRoot, homeDir };
  return {
    records: entries.flatMap((entry) => toRecords(entry, context)),
    consumedBytes: UTF8.encode(consumed).length,
  };
}
