import { HARNESS_SENSITIVE_FILE_PATTERNS } from "@/lib/constants/harness";
import {
  ClaudeHookEventName,
  ClaudeSessionStartSource,
  ClaudeStopFailureKind,
} from "@/lib/enums/harness";
import {
  AgentMessageRole,
  AgentProviderKind,
  AgentTranscriptEntryKind,
  AgentTurnErrorKind,
  AgentTurnOutcome,
  AssessmentSessionEventKind,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import { readStringField } from "@/lib/helpers/common/read-string-field";
import { classifyClaudeTool } from "@/lib/helpers/workbench/classify-claude-tool";
import { redactSecrets } from "@/lib/helpers/workbench/redact-secrets";
import { toStoredPromptText } from "@/lib/helpers/harness/to-stored-prompt-text";
import { toCwdRelativePath } from "@/lib/helpers/harness/to-cwd-relative-path";
import { toHarnessClientEventId } from "@/lib/helpers/harness/to-harness-client-event-id";
import { truncateToolOutput } from "@/lib/helpers/workbench/truncate-tool-output";
import type {
  AgentTranscriptEntryInput,
  ClaudeHookEvent,
  SessionEventInput,
  ToolUseDetail,
  TruncatedText,
} from "@/lib/schemas";
import type { HarnessStopMetrics, MappedClaudeHookEvent } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The db ids are resolved by the caller from ensureHarnessAgentSession, so the
// mapper stays pure: it never touches the database, only shapes rows from them.
type MapClaudeHookEventInput = {
  event: ClaudeHookEvent;
  receivedAt: Date;
  /** Which coding agent sent the hook, stamped onto the session-started event. */
  provider: AgentProviderKind;
  /** The resolved agent session db id the rows reference. */
  agentSessionId: string;
  /** The session's worktree db id, for the events that require one. */
  worktreeId: string;
  /** The session's current turn count, stamped onto a SessionEnd's close event. */
  sessionTurnCount: number;
  /** Turn timing recovered from the matching prompt row, for a Stop/StopFailure. */
  stopMetrics: HarnessStopMetrics;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EMPTY_OUTPUT: TruncatedText = { text: "", omittedChars: 0 };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A tool output is any JSON the tool returned; a non-string is stringified so the
// transcript always stores text, then redacted and capped to the frame budget.
function toToolOutput(raw: unknown): TruncatedText {
  if (raw === undefined || raw === null) return EMPTY_OUTPUT;
  const text = typeof raw === "string" ? raw : JSON.stringify(raw);
  return truncateToolOutput(redactSecrets(text));
}

// A basename glob (`.env*`, `*.pem`) becomes an anchored regex, so a Read of a
// credential file is matched and its contents withheld from the transcript.
function matchesSensitivePattern(basename: string): boolean {
  return HARNESS_SENSITIVE_FILE_PATTERNS.some((pattern) => {
    const source = pattern
      .split("*")
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join(".*");
    return new RegExp(`^${source}$`).test(basename);
  });
}

function isSensitiveReadPath(path: string | null): boolean {
  if (path === null) return false;
  const basename = path.split("/").at(-1) ?? path;
  return matchesSensitivePattern(basename);
}

// classifyClaudeTool caps every string; this redacts them too, since a tool's
// input can carry a secret the same way a prompt can.
function redactToolUseDetail(detail: ToolUseDetail): ToolUseDetail {
  switch (detail.toolKind) {
    case WorkbenchToolKind.FileEdit:
      return {
        ...detail,
        path: redactSecrets(detail.path),
        oldText: redactSecrets(detail.oldText),
        newText: redactSecrets(detail.newText),
      };
    case WorkbenchToolKind.FileWrite:
      return { ...detail, path: redactSecrets(detail.path) };
    case WorkbenchToolKind.FileRead:
      return { ...detail, path: redactSecrets(detail.path) };
    case WorkbenchToolKind.Bash:
      return {
        ...detail,
        command: redactSecrets(detail.command),
        description:
          detail.description === null ? null : redactSecrets(detail.description),
      };
    case WorkbenchToolKind.Search:
      return {
        ...detail,
        pattern: redactSecrets(detail.pattern),
        path: detail.path === null ? null : redactSecrets(detail.path),
      };
    case WorkbenchToolKind.Other:
      return { ...detail, inputJson: redactSecrets(detail.inputJson) };
  }
}

// rate_limit throttles; the credential family means the token is unusable;
// everything else is a generic execution failure the transcript still records.
function toTurnErrorKind(error: string | undefined): AgentTurnErrorKind {
  switch (error) {
    case ClaudeStopFailureKind.RateLimit:
      return AgentTurnErrorKind.RateLimited;
    case ClaudeStopFailureKind.AuthenticationFailed:
    case ClaudeStopFailureKind.OauthOrgNotAllowed:
    case ClaudeStopFailureKind.AccountOnHold:
    case ClaudeStopFailureKind.BillingError:
    case ClaudeStopFailureKind.CloudCredentialError:
      return AgentTurnErrorKind.CredentialInvalid;
    default:
      return AgentTurnErrorKind.ExecutionError;
  }
}

// /////////////////////////////////////////////
/* Mapper */
// /////////////////////////////////////////////

// Pure and free of clocks or ids of its own: transcript ordinals are 0-based and
// local, the caller offsets them, and every id is derived from the hook so a
// redelivered hook maps to the exact same rows.
/** Map one Claude Code hook payload to the session events and transcript rows it records. */
export async function mapClaudeHookEvent({
  event,
  receivedAt,
  provider,
  agentSessionId,
  worktreeId,
  sessionTurnCount,
  stopMetrics,
}: MapClaudeHookEventInput): Promise<MappedClaudeHookEvent> {
  const occurredAt = receivedAt.toISOString();
  const sessionId = event.session_id;
  const empty: MappedClaudeHookEvent = {
    sessionEvents: [],
    transcriptEntries: [],
    closesSession: false,
  };

  switch (event.hook_event_name) {
    case ClaudeHookEventName.SessionStart: {
      // A compact keeps the same session and starts no new turn, so it records
      // nothing; the session row already exists from its first hook.
      if (event.source === ClaudeSessionStartSource.Compact) return empty;
      // Keyed so a copy from a second settings file dedups; two genuine resumes
      // of one session collapse to one row, which only loses a lifecycle marker.
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: `${event.source ?? ""}|${event.transcript_path ?? ""}`,
      });
      const sessionEvent: SessionEventInput = {
        kind: AssessmentSessionEventKind.AgentSessionStarted,
        clientEventId,
        occurredAt,
        worktreeId,
        agentSessionId,
        payload: {
          provider,
          resumed: event.source === ClaudeSessionStartSource.Resume,
        },
      };
      return { sessionEvents: [sessionEvent], transcriptEntries: [], closesSession: false };
    }

    case ClaudeHookEventName.UserPromptSubmit: {
      const stored = toStoredPromptText(event.prompt);
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: event.prompt_id ?? null,
      });
      const trimmed = event.prompt.trim();
      const sessionEvent: SessionEventInput = {
        kind: AssessmentSessionEventKind.PromptSubmitted,
        clientEventId,
        occurredAt,
        worktreeId,
        agentSessionId,
        payload: {
          text: stored.text,
          textTruncated: stored.textTruncated,
          charCount: event.prompt.length,
          wordCount: trimmed === "" ? 0 : trimmed.split(/\s+/).length,
          composeMs: 0,
          pastedCharCount: 0,
        },
      };
      const transcriptEntry: AgentTranscriptEntryInput = {
        agentSessionId,
        ordinal: 0,
        role: AgentMessageRole.User,
        occurredAt,
        entry: { kind: AgentTranscriptEntryKind.UserPrompt, text: stored.text },
      };
      return {
        sessionEvents: [sessionEvent],
        transcriptEntries: [transcriptEntry],
        closesSession: false,
      };
    }

    case ClaudeHookEventName.PostToolUse:
    case ClaudeHookEventName.PostToolUseFailure: {
      const isError =
        event.hook_event_name === ClaudeHookEventName.PostToolUseFailure;
      const detail = redactToolUseDetail(
        classifyClaudeTool({ toolName: event.tool_name, input: event.tool_input }),
      );
      const absolutePath = readStringField(event.tool_input, "file_path");
      const toolUseId = event.tool_use_id ?? crypto.randomUUID();
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: event.tool_use_id ?? null,
      });

      // A failure carries `error`; a success carries `tool_output`, with
      // `tool_response` as the older/newer alias for the same field.
      const rawOutput = isError
        ? event.error
        : (event.tool_output ?? event.tool_response);
      // A Read of a credential file keeps the fact of the read but drops the
      // contents, so a secret never enters the transcript through tool output.
      const output =
        !isError &&
        detail.toolKind === WorkbenchToolKind.FileRead &&
        isSensitiveReadPath(absolutePath)
          ? EMPTY_OUTPUT
          : toToolOutput(rawOutput);

      const sessionEvent: SessionEventInput = {
        kind: AssessmentSessionEventKind.AgentToolUsed,
        clientEventId,
        occurredAt,
        worktreeId,
        agentSessionId,
        payload: {
          toolName: event.tool_name,
          toolKind: detail.toolKind,
          path: toCwdRelativePath({ absolutePath, cwd: event.cwd }),
          durationMs: 0,
          isError,
        },
      };
      const toolUseEntry: AgentTranscriptEntryInput = {
        agentSessionId,
        ordinal: 0,
        role: AgentMessageRole.Assistant,
        occurredAt,
        entry: {
          kind: AgentTranscriptEntryKind.ToolUse,
          toolUseId,
          toolName: event.tool_name,
          toolKind: detail.toolKind,
          detail,
        },
      };
      const toolResultEntry: AgentTranscriptEntryInput = {
        agentSessionId,
        ordinal: 1,
        role: AgentMessageRole.Tool,
        occurredAt,
        entry: {
          kind: AgentTranscriptEntryKind.ToolResult,
          toolUseId,
          isError,
          output,
          durationMs: 0,
        },
      };
      return {
        sessionEvents: [sessionEvent],
        transcriptEntries: [toolUseEntry, toolResultEntry],
        closesSession: false,
      };
    }

    case ClaudeHookEventName.Stop: {
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: event.prompt_id ?? null,
      });
      const sessionEvent: SessionEventInput = {
        kind: AssessmentSessionEventKind.AgentTurnCompleted,
        clientEventId,
        occurredAt,
        worktreeId,
        agentSessionId,
        payload: {
          durationMs: stopMetrics.durationMs,
          msToFirstToken: null,
          inputTokens: 0,
          outputTokens: 0,
          reportedCostNanoUsd: null,
          toolUseCount: stopMetrics.toolUseCount,
        },
      };
      const message = event.last_assistant_message;
      const assistantEntry: AgentTranscriptEntryInput[] =
        message === undefined || message === ""
          ? []
          : [
              {
                agentSessionId,
                ordinal: 0,
                role: AgentMessageRole.Assistant,
                occurredAt,
                entry: {
                  kind: AgentTranscriptEntryKind.AssistantText,
                  text: redactSecrets(message),
                  isPartial: false,
                },
              },
            ];
      const turnEntry: AgentTranscriptEntryInput = {
        agentSessionId,
        ordinal: assistantEntry.length,
        role: AgentMessageRole.System,
        occurredAt,
        entry: {
          kind: AgentTranscriptEntryKind.TurnResult,
          outcome: AgentTurnOutcome.Completed,
          errorKind: null,
          durationMs: stopMetrics.durationMs,
          msToFirstToken: null,
          inputTokens: 0,
          outputTokens: 0,
          reportedCostNanoUsd: null,
          toolUseCount: stopMetrics.toolUseCount,
          providerSessionId: sessionId,
        },
      };
      return {
        sessionEvents: [sessionEvent],
        transcriptEntries: [...assistantEntry, turnEntry],
        closesSession: false,
      };
    }

    case ClaudeHookEventName.StopFailure: {
      const errorKind = toTurnErrorKind(event.error ?? event.error_type);
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: event.prompt_id ?? null,
      });
      const sessionEvent: SessionEventInput = {
        kind: AssessmentSessionEventKind.AgentTurnFailed,
        clientEventId,
        occurredAt,
        worktreeId,
        agentSessionId,
        payload: { errorKind, durationMs: stopMetrics.durationMs },
      };
      const turnEntry: AgentTranscriptEntryInput = {
        agentSessionId,
        ordinal: 0,
        role: AgentMessageRole.System,
        occurredAt,
        entry: {
          kind: AgentTranscriptEntryKind.TurnResult,
          outcome: AgentTurnOutcome.Failed,
          errorKind,
          durationMs: stopMetrics.durationMs,
          msToFirstToken: null,
          inputTokens: 0,
          outputTokens: 0,
          reportedCostNanoUsd: null,
          toolUseCount: stopMetrics.toolUseCount,
          providerSessionId: sessionId,
        },
      };
      return {
        sessionEvents: [sessionEvent],
        transcriptEntries: [turnEntry],
        closesSession: false,
      };
    }

    case ClaudeHookEventName.SessionEnd: {
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: null,
      });
      const sessionEvent: SessionEventInput = {
        kind: AssessmentSessionEventKind.AgentSessionClosed,
        clientEventId,
        occurredAt,
        worktreeId,
        agentSessionId,
        payload: { turnCount: sessionTurnCount },
      };
      return {
        sessionEvents: [sessionEvent],
        transcriptEntries: [],
        closesSession: true,
      };
    }
  }
}
