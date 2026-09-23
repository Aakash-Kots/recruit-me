import {
  HARNESS_COMPACT_SUMMARY_MAX_CHARS,
  HARNESS_EVENT_DETAIL_MAX_CHARS,
  HARNESS_EVENT_LABEL_MAX_CHARS,
  HARNESS_SENSITIVE_FILE_PATTERNS,
} from "@/lib/constants/harness";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  ClaudeHookEventName,
  ClaudeSessionStartSource,
  ClaudeStopFailureKind,
} from "@/lib/enums/harness";
import {
  AgentMessageRole,
  AgentProviderKind,
  AgentSystemNoteKind,
  AgentTranscriptEntryKind,
  AgentTurnErrorKind,
  AgentTurnOutcome,
  AssessmentSessionEventKind,
  ContextCompactionPhase,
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
  /** Turn timing recovered from the matching prompt row, or a sub-agent's start, for a stop hook. */
  stopMetrics: HarnessStopMetrics;
  /** Wall time since the session's last compaction started, for a PostCompact. */
  compactionDurationMs: number | null;
  /** The disclosure the candidate accepted; fields only V5 discloses are left off below it. */
  disclosureVersion: AssessmentDisclosureVersion;
};

type ToCappedTextInput = {
  value: string;
  maxChars: number;
};

type ToTurnEntriesInput = {
  agentSessionId: string;
  occurredAt: string;
  providerSessionId: string;
  lastAssistantMessage: string | undefined;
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

// Well-formed after the cut, since a slice can split a surrogate pair and the
// event schema rejects a lone one.
function toCappedText({ value, maxChars }: ToCappedTextInput): string {
  return redactSecrets(value).slice(0, maxChars).toWellFormed();
}

function toEventLabel(value: string): string {
  return toCappedText({ value, maxChars: HARNESS_EVENT_LABEL_MAX_CHARS });
}

// A completed turn's transcript: the closing assistant message when there is one,
// then the turn result. A top-level Stop and a sub-agent's SubagentStop share it.
function toTurnEntries({
  agentSessionId,
  occurredAt,
  providerSessionId,
  lastAssistantMessage,
  stopMetrics,
}: ToTurnEntriesInput): AgentTranscriptEntryInput[] {
  const assistantEntry: AgentTranscriptEntryInput[] =
    lastAssistantMessage === undefined || lastAssistantMessage === ""
      ? []
      : [
          {
            agentSessionId,
            ordinal: 0,
            role: AgentMessageRole.Assistant,
            occurredAt,
            entry: {
              kind: AgentTranscriptEntryKind.AssistantText,
              text: redactSecrets(lastAssistantMessage),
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
      providerSessionId,
    },
  };
  return [...assistantEntry, turnEntry];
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
  compactionDurationMs,
  disclosureVersion,
}: MapClaudeHookEventInput): Promise<MappedClaudeHookEvent> {
  const occurredAt = receivedAt.toISOString();
  const sessionId = event.session_id;
  const empty: MappedClaudeHookEvent = {
    sessionEvents: [],
    transcriptEntries: [],
    closesSession: false,
  };
  const isFullHookSet = disclosureVersion >= AssessmentDisclosureVersion.V5;
  const envelope = { occurredAt, worktreeId, agentSessionId };
  const eventOnly = (sessionEvent: SessionEventInput): MappedClaudeHookEvent => ({
    sessionEvents: [sessionEvent],
    transcriptEntries: [],
    closesSession: false,
  });

  switch (event.hook_event_name) {
    case ClaudeHookEventName.SessionStart: {
      // A compact keeps the same session and starts no new turn; PostCompact
      // records the compaction itself, and ingest reads this start's model.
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
          ...(isFullHookSet
            ? {
                ...(event.source ? { source: toEventLabel(event.source) } : {}),
                ...(event.model ? { model: toEventLabel(event.model) } : {}),
                ...(event.seconds_since_last_response === undefined
                  ? {}
                  : {
                      secondsSinceLastResponse: Math.max(
                        Math.round(event.seconds_since_last_response),
                        0,
                      ),
                    }),
                ...(event.context_tokens === undefined
                  ? {}
                  : {
                      contextTokens: Math.max(
                        Math.round(event.context_tokens),
                        0,
                      ),
                    }),
              }
            : {}),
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
          ...(isFullHookSet && event.permission_mode
            ? { permissionMode: toEventLabel(event.permission_mode) }
            : {}),
          ...(isFullHookSet && event.effort?.level
            ? { effort: toEventLabel(event.effort.level) }
            : {}),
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
      const durationMs = Math.max(Math.round(event.duration_ms ?? 0), 0);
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
          durationMs,
          isError,
          ...(isError && event.is_interrupt ? { isInterrupt: true } : {}),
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
          durationMs,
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
          ...(isFullHookSet && event.background_tasks
            ? { backgroundTaskCount: event.background_tasks.length }
            : {}),
          ...(isFullHookSet && event.session_crons
            ? { sessionCronCount: event.session_crons.length }
            : {}),
        },
      };
      return {
        sessionEvents: [sessionEvent],
        transcriptEntries: toTurnEntries({
          agentSessionId,
          occurredAt,
          providerSessionId: sessionId,
          lastAssistantMessage: event.last_assistant_message,
          stopMetrics,
        }),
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

    case ClaudeHookEventName.UserPromptExpansion: {
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: event.prompt_id ?? null,
      });
      return eventOnly({
        kind: AssessmentSessionEventKind.AgentCommandExpanded,
        clientEventId,
        ...envelope,
        payload: {
          expansionType: toEventLabel(event.expansion_type),
          commandName: toEventLabel(event.command_name),
          commandSource: event.command_source
            ? toEventLabel(event.command_source)
            : null,
          commandArgs: toCappedText({
            value: event.command_args ?? "",
            maxChars: HARNESS_EVENT_DETAIL_MAX_CHARS,
          }),
        },
      });
    }

    case ClaudeHookEventName.PermissionRequest: {
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: null,
      });
      return eventOnly({
        kind: AssessmentSessionEventKind.AgentPermissionRequested,
        clientEventId,
        ...envelope,
        payload: {
          toolName: toEventLabel(event.tool_name),
          toolKind: classifyClaudeTool({
            toolName: event.tool_name,
            input: event.tool_input,
          }).toolKind,
        },
      });
    }

    case ClaudeHookEventName.PermissionDenied: {
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: null,
      });
      return eventOnly({
        kind: AssessmentSessionEventKind.AgentPermissionDenied,
        clientEventId,
        ...envelope,
        payload: {
          toolName: toEventLabel(event.tool_name),
          toolKind: classifyClaudeTool({
            toolName: event.tool_name,
            input: event.tool_input,
          }).toolKind,
          reason: event.reason
            ? toCappedText({
                value: event.reason,
                maxChars: HARNESS_EVENT_DETAIL_MAX_CHARS,
              })
            : null,
        },
      });
    }

    case ClaudeHookEventName.PostToolBatch: {
      // The first call's id is unique to this batch, so a redelivery dedups.
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: event.tool_calls[0]?.tool_use_id ?? null,
      });
      return eventOnly({
        kind: AssessmentSessionEventKind.AgentToolBatchCompleted,
        clientEventId,
        ...envelope,
        payload: { size: event.tool_calls.length },
      });
    }

    case ClaudeHookEventName.Notification: {
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: null,
      });
      return eventOnly({
        kind: AssessmentSessionEventKind.AgentNotification,
        clientEventId,
        ...envelope,
        payload: { notificationType: toEventLabel(event.notification_type) },
      });
    }

    case ClaudeHookEventName.SubagentStart: {
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: event.agent_id,
      });
      return eventOnly({
        kind: AssessmentSessionEventKind.AgentSessionStarted,
        clientEventId,
        ...envelope,
        payload: {
          provider,
          resumed: false,
          isSubagent: true,
          ...(event.agent_type ? { agentType: toEventLabel(event.agent_type) } : {}),
        },
      });
    }

    // A sub-agent runs one turn and ends, so its stop both completes the turn and
    // closes the child session; the two events share a hook, so their keys differ.
    case ClaudeHookEventName.SubagentStop: {
      const turnClientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: `${event.agent_id}:turn`,
      });
      const closedClientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: `${event.agent_id}:closed`,
      });
      const turnEvent: SessionEventInput = {
        kind: AssessmentSessionEventKind.AgentTurnCompleted,
        clientEventId: turnClientEventId,
        ...envelope,
        payload: {
          durationMs: stopMetrics.durationMs,
          msToFirstToken: null,
          inputTokens: 0,
          outputTokens: 0,
          reportedCostNanoUsd: null,
          toolUseCount: stopMetrics.toolUseCount,
        },
      };
      // The turn this hook completes has not been counted onto the row yet.
      const closedEvent: SessionEventInput = {
        kind: AssessmentSessionEventKind.AgentSessionClosed,
        clientEventId: closedClientEventId,
        ...envelope,
        payload: { turnCount: sessionTurnCount + 1 },
      };
      return {
        sessionEvents: [turnEvent, closedEvent],
        transcriptEntries: toTurnEntries({
          agentSessionId,
          occurredAt,
          providerSessionId: sessionId,
          lastAssistantMessage: event.last_assistant_message,
          stopMetrics,
        }),
        closesSession: true,
      };
    }

    case ClaudeHookEventName.PreCompact: {
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: null,
      });
      return eventOnly({
        kind: AssessmentSessionEventKind.ContextCompacted,
        clientEventId,
        ...envelope,
        payload: {
          phase: ContextCompactionPhase.Started,
          trigger: toEventLabel(event.trigger),
          durationMs: null,
          summaryChars: null,
          hadCustomInstructions: Boolean(event.custom_instructions),
        },
      });
    }

    // The summary is what the agent carries forward in place of the conversation,
    // so the transcript keeps it (redacted, capped) on the compaction note.
    case ClaudeHookEventName.PostCompact: {
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: null,
      });
      const summary = event.compact_summary
        ? toCappedText({
            value: event.compact_summary,
            maxChars: HARNESS_COMPACT_SUMMARY_MAX_CHARS,
          })
        : null;
      const sessionEvent: SessionEventInput = {
        kind: AssessmentSessionEventKind.ContextCompacted,
        clientEventId,
        ...envelope,
        payload: {
          phase: ContextCompactionPhase.Completed,
          trigger: toEventLabel(event.trigger),
          durationMs: compactionDurationMs,
          summaryChars: event.compact_summary?.length ?? null,
          hadCustomInstructions: null,
        },
      };
      const noteEntry: AgentTranscriptEntryInput = {
        agentSessionId,
        ordinal: 0,
        role: AgentMessageRole.System,
        occurredAt,
        entry: {
          kind: AgentTranscriptEntryKind.SystemNote,
          note: AgentSystemNoteKind.ContextCompacted,
          ...(summary ? { detail: summary } : {}),
        },
      };
      return {
        sessionEvents: [sessionEvent],
        transcriptEntries: [noteEntry],
        closesSession: false,
      };
    }

    // A resume reloads the same files for the same reason, so it dedups.
    case ClaudeHookEventName.InstructionsLoaded: {
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: `${event.load_reason}|${event.file_path}`,
      });
      return eventOnly({
        kind: AssessmentSessionEventKind.AgentInstructionsLoaded,
        clientEventId,
        ...envelope,
        payload: {
          memoryType: toEventLabel(event.memory_type),
          loadReason: toEventLabel(event.load_reason),
          path: toCwdRelativePath({
            absolutePath: event.file_path,
            cwd: event.cwd,
          }),
        },
      });
    }

    case ClaudeHookEventName.ConfigChange: {
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: null,
      });
      return eventOnly({
        kind: AssessmentSessionEventKind.AgentConfigChanged,
        clientEventId,
        ...envelope,
        payload: {
          source: toEventLabel(event.source),
          path: toCwdRelativePath({
            absolutePath: event.file_path ?? null,
            cwd: event.cwd,
          }),
        },
      });
    }

    case ClaudeHookEventName.PostModelSwitch: {
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: null,
      });
      return eventOnly({
        kind: AssessmentSessionEventKind.AgentModelSwitched,
        clientEventId,
        ...envelope,
        payload: {
          fromModel: event.from_model ? toEventLabel(event.from_model) : null,
          toModel: toEventLabel(event.to_model),
        },
      });
    }

    // The hook's own cwd is already the new directory, so the move is measured
    // from the directory it left.
    case ClaudeHookEventName.CwdChanged: {
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: null,
      });
      return eventOnly({
        kind: AssessmentSessionEventKind.AgentCwdChanged,
        clientEventId,
        ...envelope,
        payload: {
          path: toCwdRelativePath({
            absolutePath: event.new_cwd,
            cwd: event.old_cwd,
          }),
        },
      });
    }

    case ClaudeHookEventName.TaskCreated:
    case ClaudeHookEventName.TaskCompleted: {
      const clientEventId = await toHarnessClientEventId({
        sessionId,
        hookEventName: event.hook_event_name,
        discriminator: event.task_id,
      });
      const payload = {
        taskId: toEventLabel(event.task_id),
        subject: toCappedText({
          value: event.task_subject,
          maxChars: HARNESS_EVENT_DETAIL_MAX_CHARS,
        }),
        teammateName: event.teammate_name
          ? toEventLabel(event.teammate_name)
          : null,
      };
      return eventOnly(
        event.hook_event_name === ClaudeHookEventName.TaskCreated
          ? {
              kind: AssessmentSessionEventKind.AgentTaskCreated,
              clientEventId,
              ...envelope,
              payload,
            }
          : {
              kind: AssessmentSessionEventKind.AgentTaskCompleted,
              clientEventId,
              ...envelope,
              payload,
            },
      );
    }
  }
}
