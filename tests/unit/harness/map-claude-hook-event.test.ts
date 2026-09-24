import { describe, expect, test } from "vitest";
import {
  WORKBENCH_REDACTED_SECRET,
  WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS,
} from "@/lib/constants/workbench";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import {
  AgentProviderKind,
  AgentSystemNoteKind,
  AgentTranscriptEntryKind,
  AgentTurnErrorKind,
  AgentTurnOutcome,
  AssessmentSessionEventKind,
  ContextCompactionPhase,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import { mapClaudeHookEvent } from "@/lib/helpers/harness/map-claude-hook-event";
import { toStoredPromptText } from "@/lib/helpers/harness/to-stored-prompt-text";
import type { ClaudeHookEvent } from "@/lib/schemas";
import type { HarnessStopMetrics } from "@/lib/types/harness";
import {
  configChangeFixture,
  cwdChangedFixture,
  instructionsLoadedFixture,
  permissionRequestFixture,
  postCompactFixture,
  postToolBatchFixture,
  postToolUseAgentFixture,
  postToolUseEditFixture,
  postToolUseFailureFixture,
  preCompactFixture,
  preToolUseEditFixture,
  sessionEndFixture,
  sessionStartCompactFixture,
  sessionStartResumeContextFixture,
  sessionStartResumeFixture,
  sessionStartStartupFixture,
  stopFailureAuthenticationFixture,
  stopFailureRateLimitFixture,
  stopFixture,
  stopWithBackgroundTaskFixture,
  subagentStartFixture,
  subagentStopFixture,
  taskCompletedFixture,
  taskCreatedFixture,
  userPromptExpansionFixture,
  userPromptSubmitFixture,
  userPromptSubmitPlanModeFixture,
} from "./claude-hook-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MapOptions = {
  stopMetrics?: HarnessStopMetrics;
  provider?: AgentProviderKind;
  compactionDurationMs?: number | null;
  disclosureVersion?: AssessmentDisclosureVersion;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RECEIVED_AT = new Date("2026-09-18T12:00:00.000Z");
const AGENT_SESSION_ID = "agent-session-1";
const WORKTREE_ID = "worktree-1";
const NO_METRICS: HarnessStopMetrics = { durationMs: 0, toolUseCount: 0 };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function map(
  event: ClaudeHookEvent,
  {
    stopMetrics = NO_METRICS,
    provider = AgentProviderKind.ClaudeCode,
    compactionDurationMs = null,
    disclosureVersion = AssessmentDisclosureVersion.V4,
  }: MapOptions = {},
) {
  return mapClaudeHookEvent({
    event,
    receivedAt: RECEIVED_AT,
    agentSessionId: AGENT_SESSION_ID,
    worktreeId: WORKTREE_ID,
    sessionTurnCount: 3,
    stopMetrics,
    provider,
    compactionDurationMs,
    disclosureVersion,
  });
}

function mapFullHookSet(event: ClaudeHookEvent, options: MapOptions = {}) {
  return map(event, {
    ...options,
    disclosureVersion: AssessmentDisclosureVersion.V5,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("mapClaudeHookEvent", () => {
  test("a startup SessionStart opens a fresh, un-resumed session", async () => {
    const result = await map(sessionStartStartupFixture);

    expect(result.transcriptEntries).toEqual([]);
    expect(result.closesSession).toBe(false);
    expect(result.sessionEvents).toHaveLength(1);
    const [event] = result.sessionEvents;
    expect(event?.kind).toBe(AssessmentSessionEventKind.AgentSessionStarted);
    expect(event?.payload).toEqual({
      provider: AgentProviderKind.ClaudeCode,
      resumed: false,
    });
  });

  test("a SessionStart stamps the provider it was told the hook came from", async () => {
    const [event] = (
      await map(sessionStartStartupFixture, { provider: AgentProviderKind.Copilot })
    ).sessionEvents;

    expect(event?.payload).toEqual({
      provider: AgentProviderKind.Copilot,
      resumed: false,
    });
  });

  test("a resume SessionStart marks the session resumed", async () => {
    const [event] = (await map(sessionStartResumeFixture)).sessionEvents;

    expect(event?.payload).toEqual({
      provider: AgentProviderKind.ClaudeCode,
      resumed: true,
    });
  });

  test("a redelivered SessionStart maps to the same client event id", async () => {
    const [first] = (await map(sessionStartStartupFixture)).sessionEvents;
    const [second] = (await map(sessionStartStartupFixture)).sessionEvents;
    const [resume] = (await map(sessionStartResumeFixture)).sessionEvents;

    expect(first?.clientEventId).toBe(second?.clientEventId);
    expect(resume?.clientEventId).not.toBe(first?.clientEventId);
  });

  test("a compact SessionStart records nothing", async () => {
    const result = await map(sessionStartCompactFixture);

    expect(result.sessionEvents).toEqual([]);
    expect(result.transcriptEntries).toEqual([]);
    expect(result.closesSession).toBe(false);
  });

  test("a PreToolUse records nothing here, since only the edit ledger reads it", async () => {
    const result = await map(preToolUseEditFixture, {
      disclosureVersion: AssessmentDisclosureVersion.V6,
    });

    expect(result.sessionEvents).toEqual([]);
    expect(result.transcriptEntries).toEqual([]);
  });

  test("a UserPromptSubmit emits a prompt event and a user transcript row", async () => {
    const result = await map(userPromptSubmitFixture);
    const [event] = result.sessionEvents;
    const [entry] = result.transcriptEntries;

    expect(event?.kind).toBe(AssessmentSessionEventKind.PromptSubmitted);
    expect(entry?.entry.kind).toBe(AgentTranscriptEntryKind.UserPrompt);
  });

  test("a PostToolUse Edit maps to a cwd-relative tool event and a use/result pair", async () => {
    const result = await map(postToolUseEditFixture);
    const [event] = result.sessionEvents;

    expect(event?.kind).toBe(AssessmentSessionEventKind.AgentToolUsed);
    expect(event?.payload).toMatchObject({
      toolName: "Edit",
      toolKind: WorkbenchToolKind.FileEdit,
      path: "src/routes/login.ts",
      isError: false,
    });
    expect(
      result.transcriptEntries.map((entry) => entry.entry.kind),
    ).toEqual([
      AgentTranscriptEntryKind.ToolUse,
      AgentTranscriptEntryKind.ToolResult,
    ]);
  });

  test("a PostToolUseFailure records the error output and flags the result", async () => {
    const result = await map(postToolUseFailureFixture);
    const [event] = result.sessionEvents;
    const resultEntry = result.transcriptEntries[1]?.entry;

    expect(event?.payload).toMatchObject({ isError: true });
    if (resultEntry?.kind !== AgentTranscriptEntryKind.ToolResult) {
      throw new Error("expected a tool result entry");
    }
    expect(resultEntry.isError).toBe(true);
    expect(resultEntry.output.text).toBe("Command failed with exit code 1");
  });

  test("a Stop completes the turn with the recovered metrics", async () => {
    const result = await map(stopFixture, {
      stopMetrics: { durationMs: 4200, toolUseCount: 2 },
    });
    const [event] = result.sessionEvents;

    expect(event?.kind).toBe(AssessmentSessionEventKind.AgentTurnCompleted);
    expect(event?.payload).toMatchObject({ durationMs: 4200, toolUseCount: 2 });
    const kinds = result.transcriptEntries.map((entry) => entry.entry.kind);
    expect(kinds).toEqual([
      AgentTranscriptEntryKind.AssistantText,
      AgentTranscriptEntryKind.TurnResult,
    ]);
  });

  test("a StopFailure with rate_limit fails the turn as rate-limited", async () => {
    const result = await map(stopFailureRateLimitFixture);
    const [event] = result.sessionEvents;
    const turnEntry = result.transcriptEntries[0]?.entry;

    expect(event?.kind).toBe(AssessmentSessionEventKind.AgentTurnFailed);
    expect(event?.payload).toMatchObject({
      errorKind: AgentTurnErrorKind.RateLimited,
    });
    if (turnEntry?.kind !== AgentTranscriptEntryKind.TurnResult) {
      throw new Error("expected a turn result entry");
    }
    expect(turnEntry.outcome).toBe(AgentTurnOutcome.Failed);
  });

  test("a StopFailure classifies from the error field Claude Code sends", async () => {
    const [event] = (await map(stopFailureAuthenticationFixture)).sessionEvents;

    expect(event?.payload).toMatchObject({
      errorKind: AgentTurnErrorKind.CredentialInvalid,
    });
  });

  test("a StopFailure prefers error over a conflicting error_type", async () => {
    const event: ClaudeHookEvent = {
      hook_event_name: ClaudeHookEventName.StopFailure,
      session_id: "s",
      error: "rate_limit",
      error_type: "billing_error",
    };
    const [mapped] = (await map(event)).sessionEvents;

    expect(mapped?.payload).toMatchObject({
      errorKind: AgentTurnErrorKind.RateLimited,
    });
  });

  test("an unrecognized StopFailure error_type falls through to an execution error", async () => {
    const event: ClaudeHookEvent = {
      hook_event_name: ClaudeHookEventName.StopFailure,
      session_id: "s",
      error_type: "model_not_found",
    };
    const [mapped] = (await map(event)).sessionEvents;

    expect(mapped?.payload).toMatchObject({
      errorKind: AgentTurnErrorKind.ExecutionError,
    });
  });

  test("a credential-family StopFailure fails as an invalid credential", async () => {
    const event: ClaudeHookEvent = {
      hook_event_name: ClaudeHookEventName.StopFailure,
      session_id: "s",
      error_type: "billing_error",
    };
    const [mapped] = (await map(event)).sessionEvents;

    expect(mapped?.payload).toMatchObject({
      errorKind: AgentTurnErrorKind.CredentialInvalid,
    });
  });

  test("a SessionEnd closes the session and stamps its turn count", async () => {
    const result = await map(sessionEndFixture);
    const [event] = result.sessionEvents;

    expect(result.closesSession).toBe(true);
    expect(event?.kind).toBe(AssessmentSessionEventKind.AgentSessionClosed);
    expect(event?.payload).toEqual({ turnCount: 3 });
  });

  test("an oversized tool output is truncated to the transcript budget", async () => {
    const raw = "x".repeat(WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS + 500);
    const event: ClaudeHookEvent = {
      hook_event_name: ClaudeHookEventName.PostToolUse,
      session_id: "s",
      cwd: "/repo",
      tool_name: "Bash",
      tool_use_id: "toolu_big",
      tool_input: { command: "cat huge.log" },
      tool_output: raw,
    };
    const resultEntry = (await map(event)).transcriptEntries[1]?.entry;

    if (resultEntry?.kind !== AgentTranscriptEntryKind.ToolResult) {
      throw new Error("expected a tool result entry");
    }
    expect(resultEntry.output.text.length).toBeLessThan(raw.length);
    expect(resultEntry.output.text).toContain("characters omitted");
    expect(resultEntry.output.omittedChars).toBe(500);
  });

  test("a non-string tool output is stringified before it is stored", async () => {
    const event: ClaudeHookEvent = {
      hook_event_name: ClaudeHookEventName.PostToolUse,
      session_id: "s",
      cwd: "/repo",
      tool_name: "Bash",
      tool_use_id: "toolu_json",
      tool_input: { command: "echo hi" },
      tool_output: { stdout: "hi", exitCode: 0 },
    };
    const resultEntry = (await map(event)).transcriptEntries[1]?.entry;

    if (resultEntry?.kind !== AgentTranscriptEntryKind.ToolResult) {
      throw new Error("expected a tool result entry");
    }
    expect(resultEntry.output.text).toBe(
      JSON.stringify({ stdout: "hi", exitCode: 0 }),
    );
  });

  test("a Read of a credential file drops the output but keeps the tool event", async () => {
    const event: ClaudeHookEvent = {
      hook_event_name: ClaudeHookEventName.PostToolUse,
      session_id: "s",
      cwd: "/repo",
      tool_name: "Read",
      tool_use_id: "toolu_env",
      tool_input: { file_path: "/repo/.env.local" },
      tool_output: "OPENAI_API_KEY=sk-secret-value-1234567890",
    };
    const result = await map(event);
    const resultEntry = result.transcriptEntries[1]?.entry;

    expect(result.sessionEvents).toHaveLength(1);
    if (resultEntry?.kind !== AgentTranscriptEntryKind.ToolResult) {
      throw new Error("expected a tool result entry");
    }
    expect(resultEntry.output.text).toBe("");
  });

  test("a prompt secret is redacted identically in the event and the transcript", async () => {
    const secret = `sk-ant-${"A".repeat(30)}`;
    const event: ClaudeHookEvent = {
      hook_event_name: ClaudeHookEventName.UserPromptSubmit,
      session_id: "s",
      cwd: "/repo",
      prompt_id: "p1",
      prompt: `use this key ${secret} for the client`,
    };
    const result = await map(event);
    const [sessionEvent] = result.sessionEvents;
    const [entry] = result.transcriptEntries;

    if (
      sessionEvent?.kind !== AssessmentSessionEventKind.PromptSubmitted ||
      entry?.entry.kind !== AgentTranscriptEntryKind.UserPrompt
    ) {
      throw new Error("expected a prompt event and a user transcript row");
    }
    const expected = toStoredPromptText(event.prompt).text;
    expect(sessionEvent.payload.text).toBe(expected);
    expect(entry.entry.text).toBe(expected);
    expect(sessionEvent.payload.text).toContain(WORKBENCH_REDACTED_SECRET);
    expect(sessionEvent.payload.text).not.toContain(secret);
  });

  test("a keyed hook maps to the same client event id on redelivery", async () => {
    const first = (await map(postToolUseEditFixture)).sessionEvents[0]?.clientEventId;
    const second = (await map(postToolUseEditFixture)).sessionEvents[0]?.clientEventId;

    expect(first).toBeDefined();
    expect(first).toBe(second);
  });

  test("a prompt with no prompt_id still maps but is not deterministically keyed", async () => {
    const event: ClaudeHookEvent = {
      hook_event_name: ClaudeHookEventName.UserPromptSubmit,
      session_id: "s",
      cwd: "/repo",
      prompt: "no prompt id here",
    };
    const first = (await map(event)).sessionEvents[0]?.clientEventId;
    const second = (await map(event)).sessionEvents[0]?.clientEventId;

    expect(first).toBeDefined();
    expect(first).not.toBe(second);
  });
});

describe("mapClaudeHookEvent under the full hook set", () => {
  test("a resume SessionStart records its context fields from V5 only", async () => {
    const [full] = (await mapFullHookSet(sessionStartResumeContextFixture))
      .sessionEvents;
    const [legacy] = (await map(sessionStartResumeContextFixture)).sessionEvents;

    expect(full?.payload).toEqual({
      provider: AgentProviderKind.ClaudeCode,
      resumed: true,
      source: "resume",
      secondsSinceLastResponse: 167,
      contextTokens: 22711,
    });
    expect(legacy?.payload).toEqual({
      provider: AgentProviderKind.ClaudeCode,
      resumed: true,
    });
  });

  test("a prompt carries its permission mode and effort from V5 only", async () => {
    const [full] = (await mapFullHookSet(userPromptSubmitPlanModeFixture))
      .sessionEvents;
    const [legacy] = (await map(userPromptSubmitPlanModeFixture)).sessionEvents;

    expect(full?.payload).toMatchObject({ permissionMode: "plan", effort: "medium" });
    expect(legacy?.payload).not.toHaveProperty("permissionMode");
    expect(legacy?.payload).not.toHaveProperty("effort");
  });

  test("a tool event takes its duration from duration_ms in every version", async () => {
    const [legacy] = (await map(postToolUseAgentFixture)).sessionEvents;

    expect(legacy?.payload).toMatchObject({ durationMs: 3603 });
  });

  test("a cancelled tool is flagged as an interrupt, not only an error", async () => {
    const [event] = (
      await mapFullHookSet({ ...postToolUseFailureFixture, is_interrupt: true })
    ).sessionEvents;

    expect(event?.payload).toMatchObject({ isError: true, isInterrupt: true });
  });

  test("a Stop counts the background tasks still running", async () => {
    const [event] = (await mapFullHookSet(stopWithBackgroundTaskFixture))
      .sessionEvents;

    expect(event?.payload).toMatchObject({
      backgroundTaskCount: 1,
      sessionCronCount: 0,
    });
  });

  test("a slash command expansion records the command, not the expanded prompt", async () => {
    const [event] = (await mapFullHookSet(userPromptExpansionFixture))
      .sessionEvents;

    expect(event?.kind).toBe(AssessmentSessionEventKind.AgentCommandExpanded);
    expect(event?.payload).toEqual({
      expansionType: "slash_command",
      commandName: "greet",
      commandSource: "projectSettings",
      commandArgs: "Alice",
    });
  });

  test("a permission prompt records the tool it asked about", async () => {
    const [event] = (await mapFullHookSet(permissionRequestFixture))
      .sessionEvents;

    expect(event?.kind).toBe(AssessmentSessionEventKind.AgentPermissionRequested);
    expect(event?.payload).toEqual({
      toolName: "Bash",
      toolKind: WorkbenchToolKind.Bash,
    });
  });

  test("a permission denial keeps its redacted reason", async () => {
    const secret = `sk-ant-${"B".repeat(30)}`;
    const [event] = (
      await mapFullHookSet({
        hook_event_name: ClaudeHookEventName.PermissionDenied,
        session_id: "s",
        tool_name: "Bash",
        tool_input: { command: "curl example.com" },
        reason: `blocked a call carrying ${secret}`,
      })
    ).sessionEvents;

    if (event?.kind !== AssessmentSessionEventKind.AgentPermissionDenied) {
      throw new Error("expected a permission-denied event");
    }
    expect(event.payload.reason).toContain(WORKBENCH_REDACTED_SECRET);
    expect(event.payload.reason).not.toContain(secret);
  });

  test("a tool batch records its size and dedups on its first call", async () => {
    const first = await mapFullHookSet(postToolBatchFixture);
    const second = await mapFullHookSet(postToolBatchFixture);

    expect(first.sessionEvents[0]?.payload).toEqual({ size: 2 });
    expect(first.sessionEvents[0]?.clientEventId).toBe(
      second.sessionEvents[0]?.clientEventId,
    );
  });

  test("a notification records its type", async () => {
    const [event] = (
      await mapFullHookSet({
        hook_event_name: ClaudeHookEventName.Notification,
        session_id: "s",
        notification_type: "permission_prompt",
        message: "Claude needs your permission to use Bash",
      })
    ).sessionEvents;

    expect(event?.kind).toBe(AssessmentSessionEventKind.AgentNotification);
    expect(event?.payload).toEqual({ notificationType: "permission_prompt" });
  });

  test("a SubagentStart opens a sub-agent session with its type", async () => {
    const result = await mapFullHookSet(subagentStartFixture);
    const [event] = result.sessionEvents;

    expect(result.closesSession).toBe(false);
    expect(event?.kind).toBe(AssessmentSessionEventKind.AgentSessionStarted);
    expect(event?.payload).toEqual({
      provider: AgentProviderKind.ClaudeCode,
      resumed: false,
      isSubagent: true,
      agentType: "Explore",
    });
  });

  test("a SubagentStop completes the sub-agent's turn and closes its session", async () => {
    const result = await mapFullHookSet(subagentStopFixture, {
      stopMetrics: { durationMs: 3600, toolUseCount: 1 },
    });

    expect(result.closesSession).toBe(true);
    expect(result.sessionEvents.map((event) => event.kind)).toEqual([
      AssessmentSessionEventKind.AgentTurnCompleted,
      AssessmentSessionEventKind.AgentSessionClosed,
    ]);
    expect(result.sessionEvents[0]?.payload).toMatchObject({
      durationMs: 3600,
      toolUseCount: 1,
    });
    expect(result.sessionEvents[1]?.payload).toEqual({ turnCount: 4 });
    expect(
      new Set(result.sessionEvents.map((event) => event.clientEventId)).size,
    ).toBe(2);
    expect(result.transcriptEntries.map((entry) => entry.entry.kind)).toEqual([
      AgentTranscriptEntryKind.AssistantText,
      AgentTranscriptEntryKind.TurnResult,
    ]);
  });

  test("a PreCompact records the started edge with its instructions flag", async () => {
    const [event] = (await mapFullHookSet(preCompactFixture)).sessionEvents;

    expect(event?.kind).toBe(AssessmentSessionEventKind.ContextCompacted);
    expect(event?.payload).toEqual({
      phase: ContextCompactionPhase.Started,
      trigger: "manual",
      durationMs: null,
      summaryChars: null,
      hadCustomInstructions: true,
    });
  });

  test("a PostCompact records the completed edge and a summary note", async () => {
    if (postCompactFixture.hook_event_name !== ClaudeHookEventName.PostCompact) {
      throw new Error("expected a PostCompact fixture");
    }
    const summary = postCompactFixture.compact_summary;
    const result = await mapFullHookSet(postCompactFixture, {
      compactionDurationMs: 14000,
    });
    const [event] = result.sessionEvents;
    const [note] = result.transcriptEntries;

    expect(event?.payload).toEqual({
      phase: ContextCompactionPhase.Completed,
      trigger: "manual",
      durationMs: 14000,
      summaryChars: summary?.length,
      hadCustomInstructions: null,
    });
    expect(note?.entry).toEqual({
      kind: AgentTranscriptEntryKind.SystemNote,
      note: AgentSystemNoteKind.ContextCompacted,
      detail: summary,
    });
  });

  test("an instructions load records the cwd-relative file", async () => {
    const [event] = (await mapFullHookSet(instructionsLoadedFixture))
      .sessionEvents;

    expect(event?.payload).toEqual({
      memoryType: "Project",
      loadReason: "session_start",
      path: "CLAUDE.md",
    });
  });

  test("a settings change records its source and cwd-relative file", async () => {
    const [event] = (await mapFullHookSet(configChangeFixture)).sessionEvents;

    expect(event?.kind).toBe(AssessmentSessionEventKind.AgentConfigChanged);
    expect(event?.payload).toEqual({
      source: "project_settings",
      path: ".claude/settings.json",
    });
  });

  test("a model switch records both models", async () => {
    const [event] = (
      await mapFullHookSet({
        hook_event_name: ClaudeHookEventName.PostModelSwitch,
        session_id: "s",
        from_model: "claude-sonnet-5",
        to_model: "claude-opus-5-5",
      })
    ).sessionEvents;

    expect(event?.kind).toBe(AssessmentSessionEventKind.AgentModelSwitched);
    expect(event?.payload).toEqual({
      fromModel: "claude-sonnet-5",
      toModel: "claude-opus-5-5",
    });
  });

  test("a cwd change is measured from the directory it left", async () => {
    const [event] = (await mapFullHookSet(cwdChangedFixture)).sessionEvents;

    expect(event?.payload).toEqual({ path: "src" });
  });

  test("a task's creation and completion share a payload but not an id", async () => {
    const [created] = (await mapFullHookSet(taskCreatedFixture)).sessionEvents;
    const [completed] = (await mapFullHookSet(taskCompletedFixture))
      .sessionEvents;

    expect(created?.kind).toBe(AssessmentSessionEventKind.AgentTaskCreated);
    expect(completed?.kind).toBe(AssessmentSessionEventKind.AgentTaskCompleted);
    expect(created?.payload).toEqual({
      taskId: "1",
      subject: "write multiply",
      teammateName: null,
    });
    expect(created?.clientEventId).not.toBe(completed?.clientEventId);
  });
});
