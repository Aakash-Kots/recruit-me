import {
  CAPTURE_MESSAGE_TEXT_MAX_CHARS,
  CAPTURE_PAYLOAD_STRING_MAX_CHARS,
} from "@/lib/constants/capture";
import {
  HARNESS_CLAUDE_AGENT_TOOL_NAME,
  HARNESS_COMPACT_SUMMARY_MAX_CHARS,
} from "@/lib/constants/harness";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { ClaudeEditToolName, ClaudeHookEventName } from "@/lib/enums/harness";
import { WorkbenchToolKind } from "@/lib/enums/workbench";
import { toRedactedCaptureJson } from "@/lib/helpers/capture/to-redacted-capture-json";
import { readStringField } from "@/lib/helpers/common/read-string-field";
import { isSensitiveFilePath } from "@/lib/helpers/harness/is-sensitive-file-path";
import { toCappedText } from "@/lib/helpers/harness/to-capped-text";
import { toStoredPromptText } from "@/lib/helpers/harness/to-stored-prompt-text";
import { toToolOutput } from "@/lib/helpers/harness/to-tool-output";
import { classifyClaudeTool } from "@/lib/helpers/workbench/classify-claude-tool";
import {
  type CaptureAgentResult,
  type CaptureBackgroundTask,
  type CaptureEditBlob,
  type CaptureJson,
  type ClaudeHookEvent,
  claudeAgentToolResponseSchema,
  claudeBackgroundTaskSchema,
  claudeBashToolResponseSchema,
  type TruncatedText,
} from "@/lib/schemas";
import type { CaptureBlobInput, HookCapturePayload } from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToHookCapturePayloadInput = {
  event: ClaudeHookEvent;
  /** The disclosure the candidate accepted; fields only V5 discloses are left off below it. */
  disclosureVersion: AssessmentDisclosureVersion;
  /** Whether the route refused the hook. */
  blocked: boolean;
};

type ToToolCaptureInput = {
  toolName: string;
  toolInput: unknown;
  /** The tool's raw result, or undefined before it has run. */
  toolResponse: unknown;
  /** Whether an edit tool's full content is kept in a blob. */
  isBlobKept: boolean;
};

type ToolCapture = {
  toolInput: CaptureJson;
  blob: CaptureBlobInput | null;
};

type BashFacts = {
  interrupted: boolean | undefined;
  background_task_id: string | undefined;
};

type ToBashFactsInput = {
  toolName: string;
  toolInput: unknown;
  toolResponse: unknown;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EDIT_TOOL_NAMES: readonly string[] = Object.values(ClaudeEditToolName);

// The fields the edit mapper reads off an Edit, Write or NotebookEdit result to
// rebuild the diff and hash the file; everything else in the result is dropped.
const EDIT_RESPONSE_FIELDS: readonly string[] = [
  "originalFile",
  "structuredPatch",
  "userModified",
  "type",
  "content",
  "original_file",
  "updated_file",
];

const EDIT_BLOB_CONTENT_TYPE = "application/json";

const EMPTY_OUTPUT: TruncatedText = { text: "", omittedChars: 0 };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toLabel(value: string | undefined): string | undefined {
  return value === undefined
    ? undefined
    : toCappedText({ value, maxChars: CAPTURE_PAYLOAD_STRING_MAX_CHARS });
}

function toMessage(value: string | undefined): string | undefined {
  return value === undefined
    ? undefined
    : toCappedText({ value, maxChars: CAPTURE_MESSAGE_TEXT_MAX_CHARS });
}

function toEditResponseFields(toolResponse: unknown): CaptureJson | undefined {
  if (
    typeof toolResponse !== "object" ||
    toolResponse === null ||
    Array.isArray(toolResponse)
  ) {
    return undefined;
  }
  const kept = Object.entries(toolResponse).filter(([key]) =>
    EDIT_RESPONSE_FIELDS.includes(key),
  );
  return toRedactedCaptureJson({
    value: Object.fromEntries(kept),
    maxChars: Number.POSITIVE_INFINITY,
  });
}

// An edit tool keeps only its path inline and its whole input and result in a
// blob, unless the path is a credential file: then only the path survives.
function toToolCapture({
  toolName,
  toolInput,
  toolResponse,
  isBlobKept,
}: ToToolCaptureInput): ToolCapture {
  if (!EDIT_TOOL_NAMES.includes(toolName)) {
    return {
      toolInput: toRedactedCaptureJson({
        value: toolInput,
        maxChars: CAPTURE_PAYLOAD_STRING_MAX_CHARS,
      }),
      blob: null,
    };
  }
  const pathField =
    toolName === ClaudeEditToolName.NotebookEdit
      ? "notebook_path"
      : "file_path";
  const path = readStringField(toolInput, pathField);
  const inlineInput = path === null ? {} : { [pathField]: toLabel(path) ?? "" };
  if (!isBlobKept || isSensitiveFilePath(path)) {
    return { toolInput: inlineInput, blob: null };
  }
  const editBlob: CaptureEditBlob = {
    tool_input: toRedactedCaptureJson({
      value: toolInput,
      maxChars: Number.POSITIVE_INFINITY,
    }),
    tool_response: toEditResponseFields(toolResponse),
  };
  return {
    toolInput: inlineInput,
    blob: {
      body: JSON.stringify(editBlob),
      contentType: EDIT_BLOB_CONTENT_TYPE,
    },
  };
}

// Read before the output is capped, since a long stdout would cut both off; they
// say whether the command was killed or is still writing to the checkout.
function toBashFacts({
  toolName,
  toolInput,
  toolResponse,
}: ToBashFactsInput): BashFacts {
  const isBash =
    classifyClaudeTool({ toolName, input: toolInput }).toolKind ===
    WorkbenchToolKind.Bash;
  const parsed = isBash
    ? claudeBashToolResponseSchema.safeParse(toolResponse)
    : null;
  if (!parsed?.success) {
    return { interrupted: undefined, background_task_id: undefined };
  }
  return {
    interrupted: parsed.data.interrupted,
    background_task_id: toLabel(parsed.data.backgroundTaskId),
  };
}

function toAgentResult(toolResponse: unknown): CaptureAgentResult | undefined {
  const parsed = claudeAgentToolResponseSchema.safeParse(toolResponse);
  if (!parsed.success) return undefined;
  const { agentId, status, resolvedModel, totalDurationMs, usage } =
    parsed.data;
  return {
    agentId: toLabel(agentId) ?? "",
    status: toLabel(status),
    resolvedModel: toLabel(resolvedModel),
    totalDurationMs,
    usage: usage && {
      input_tokens: usage.input_tokens,
      output_tokens: usage.output_tokens,
      cache_creation_input_tokens: usage.cache_creation_input_tokens,
      cache_read_input_tokens: usage.cache_read_input_tokens,
    },
  };
}

// An element of an unknown shape is dropped rather than failing the whole hook.
function toBackgroundTasks(tasks: unknown[]): CaptureBackgroundTask[] {
  return tasks.flatMap((task) => {
    const parsed = claudeBackgroundTaskSchema.safeParse(task);
    if (!parsed.success) return [];
    return [
      {
        id: toLabel(parsed.data.id) ?? "",
        type: toLabel(parsed.data.type),
        status: toLabel(parsed.data.status),
        agent_type: toLabel(parsed.data.agent_type),
      },
    ];
  });
}

// /////////////////////////////////////////////
/* Payload */
// /////////////////////////////////////////////

// Kept field by field, so a field Claude Code adds is dropped until we choose to
// keep it; transcript paths are never kept, being paths on the candidate's machine.
/** Trim, redact and cap one Claude hook to the payload its capture event stores. */
export function toHookCapturePayload({
  event,
  disclosureVersion,
  blocked,
}: ToHookCapturePayloadInput): HookCapturePayload {
  const isFullHookSet = disclosureVersion >= AssessmentDisclosureVersion.V5;
  const base = {
    cwd: toLabel(event.cwd),
    prompt_id: toLabel(event.prompt_id),
    agent_id: toLabel(event.agent_id),
    agent_type: toLabel(event.agent_type),
    permission_mode: isFullHookSet ? toLabel(event.permission_mode) : undefined,
    effort:
      isFullHookSet && event.effort
        ? { level: toLabel(event.effort.level) }
        : undefined,
    blocked,
  };
  const inlineOnly = (
    payload: HookCapturePayload["payload"],
  ): HookCapturePayload => ({ payload, blob: null });

  switch (event.hook_event_name) {
    case ClaudeHookEventName.SessionStart:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        source: toLabel(event.source),
        ...(isFullHookSet
          ? {
              model: toLabel(event.model),
              seconds_since_last_response: event.seconds_since_last_response,
              context_tokens: event.context_tokens,
            }
          : {}),
      });

    case ClaudeHookEventName.UserPromptSubmit: {
      const stored = toStoredPromptText(event.prompt);
      const trimmed = event.prompt.trim();
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        // jsonb rejects a lone surrogate, which the stored cap can leave mid-pair.
        prompt: stored.text.toWellFormed(),
        prompt_truncated: stored.textTruncated,
        prompt_char_count: event.prompt.length,
        prompt_word_count: trimmed === "" ? 0 : trimmed.split(/\s+/).length,
      });
    }

    case ClaudeHookEventName.PreToolUse: {
      const tool = toToolCapture({
        toolName: event.tool_name,
        toolInput: event.tool_input,
        toolResponse: undefined,
        isBlobKept: true,
      });
      return {
        payload: {
          ...base,
          hook_event_name: event.hook_event_name,
          tool_name: toLabel(event.tool_name) ?? "",
          tool_use_id: toLabel(event.tool_use_id),
          tool_input: tool.toolInput,
        },
        blob: tool.blob,
      };
    }

    case ClaudeHookEventName.PostToolUse: {
      // `tool_output` is the live field; `tool_response` the older/newer alias.
      const toolResponse = event.tool_output ?? event.tool_response;
      const tool = toToolCapture({
        toolName: event.tool_name,
        toolInput: event.tool_input,
        toolResponse,
        isBlobKept: true,
      });
      const isEdit = EDIT_TOOL_NAMES.includes(event.tool_name);
      // A Read of a credential file keeps the fact of the read, never its contents.
      const isSensitiveRead =
        classifyClaudeTool({
          toolName: event.tool_name,
          input: event.tool_input,
        }).toolKind === WorkbenchToolKind.FileRead &&
        isSensitiveFilePath(readStringField(event.tool_input, "file_path"));
      return {
        payload: {
          ...base,
          hook_event_name: event.hook_event_name,
          tool_name: toLabel(event.tool_name) ?? "",
          tool_use_id: toLabel(event.tool_use_id),
          tool_input: tool.toolInput,
          duration_ms: event.duration_ms,
          tool_output: isEdit
            ? undefined
            : isSensitiveRead
              ? EMPTY_OUTPUT
              : toToolOutput(toolResponse),
          ...toBashFacts({
            toolName: event.tool_name,
            toolInput: event.tool_input,
            toolResponse,
          }),
          agent_result:
            event.tool_name === HARNESS_CLAUDE_AGENT_TOOL_NAME
              ? toAgentResult(toolResponse)
              : undefined,
        },
        blob: tool.blob,
      };
    }

    case ClaudeHookEventName.PostToolUseFailure: {
      const tool = toToolCapture({
        toolName: event.tool_name,
        toolInput: event.tool_input,
        toolResponse: event.tool_response,
        isBlobKept: true,
      });
      return {
        payload: {
          ...base,
          hook_event_name: event.hook_event_name,
          tool_name: toLabel(event.tool_name) ?? "",
          tool_use_id: toLabel(event.tool_use_id),
          tool_input: tool.toolInput,
          duration_ms: event.duration_ms,
          error: toToolOutput(event.error),
          is_interrupt: event.is_interrupt,
          ...toBashFacts({
            toolName: event.tool_name,
            toolInput: event.tool_input,
            toolResponse: event.tool_response,
          }),
        },
        blob: tool.blob,
      };
    }

    case ClaudeHookEventName.Stop:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        last_assistant_message: toMessage(event.last_assistant_message),
        ...(isFullHookSet
          ? {
              background_tasks: event.background_tasks
                ? toBackgroundTasks(event.background_tasks)
                : undefined,
              session_cron_count: event.session_crons?.length,
            }
          : {}),
      });

    case ClaudeHookEventName.StopFailure:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        error: toLabel(event.error),
        error_type: toLabel(event.error_type),
        error_details: toLabel(event.error_details),
        last_assistant_message: toMessage(
          typeof event.last_assistant_message === "string"
            ? event.last_assistant_message
            : undefined,
        ),
      });

    case ClaudeHookEventName.SessionEnd:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        reason: toLabel(event.reason),
      });

    case ClaudeHookEventName.UserPromptExpansion:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        expansion_type: toLabel(event.expansion_type) ?? "",
        command_name: toLabel(event.command_name) ?? "",
        command_args: toLabel(event.command_args),
        command_source: toLabel(event.command_source),
      });

    case ClaudeHookEventName.PermissionRequest:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        tool_name: toLabel(event.tool_name) ?? "",
        tool_input: toToolCapture({
          toolName: event.tool_name,
          toolInput: event.tool_input,
          toolResponse: undefined,
          isBlobKept: false,
        }).toolInput,
      });

    case ClaudeHookEventName.PermissionDenied:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        tool_name: toLabel(event.tool_name) ?? "",
        tool_input: toToolCapture({
          toolName: event.tool_name,
          toolInput: event.tool_input,
          toolResponse: undefined,
          isBlobKept: false,
        }).toolInput,
        reason: toLabel(event.reason),
      });

    // Each call's input and result already rode its own PostToolUse.
    case ClaudeHookEventName.PostToolBatch:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        tool_calls: event.tool_calls.map((call) => ({
          tool_name: toLabel(call.tool_name) ?? "",
          tool_use_id: toLabel(call.tool_use_id),
        })),
      });

    case ClaudeHookEventName.Notification:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        notification_type: toLabel(event.notification_type) ?? "",
      });

    case ClaudeHookEventName.SubagentStart:
      return inlineOnly({ ...base, hook_event_name: event.hook_event_name });

    case ClaudeHookEventName.SubagentStop:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        last_assistant_message: toMessage(event.last_assistant_message),
      });

    case ClaudeHookEventName.PreCompact:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        trigger: toLabel(event.trigger) ?? "",
        custom_instructions: toLabel(event.custom_instructions ?? undefined),
      });

    // The summary is what the agent carries forward in place of the conversation.
    case ClaudeHookEventName.PostCompact:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        trigger: toLabel(event.trigger) ?? "",
        compact_summary:
          event.compact_summary === undefined
            ? undefined
            : toCappedText({
                value: event.compact_summary,
                maxChars: HARNESS_COMPACT_SUMMARY_MAX_CHARS,
              }),
        compact_summary_char_count: event.compact_summary?.length,
      });

    case ClaudeHookEventName.InstructionsLoaded:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        file_path: toLabel(event.file_path) ?? "",
        memory_type: toLabel(event.memory_type) ?? "",
        load_reason: toLabel(event.load_reason) ?? "",
      });

    case ClaudeHookEventName.ConfigChange:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        source: toLabel(event.source) ?? "",
        file_path: toLabel(event.file_path),
      });

    case ClaudeHookEventName.PostModelSwitch:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        from_model: toLabel(event.from_model),
        to_model: toLabel(event.to_model) ?? "",
      });

    case ClaudeHookEventName.CwdChanged:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        old_cwd: toLabel(event.old_cwd),
        new_cwd: toLabel(event.new_cwd) ?? "",
      });

    case ClaudeHookEventName.TaskCreated:
    case ClaudeHookEventName.TaskCompleted:
      return inlineOnly({
        ...base,
        hook_event_name: event.hook_event_name,
        task_id: toLabel(event.task_id) ?? "",
        task_subject: toLabel(event.task_subject) ?? "",
        teammate_name: toLabel(event.teammate_name),
      });
  }
}
