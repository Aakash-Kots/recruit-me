import { describe, expect, test } from "vitest";
import {
  WORKBENCH_REDACTED_SECRET,
  WORKBENCH_TRANSCRIPT_MAX_TOOL_OUTPUT_CHARS,
} from "@/lib/constants/workbench";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import {
  AgentProviderKind,
  AgentTranscriptEntryKind,
  AgentTurnErrorKind,
  AgentTurnOutcome,
  AssessmentSessionEventKind,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import { mapClaudeHookEvent } from "@/lib/helpers/harness/map-claude-hook-event";
import { toStoredPromptText } from "@/lib/helpers/harness/to-stored-prompt-text";
import type { ClaudeHookEvent } from "@/lib/schemas";
import type { HarnessStopMetrics } from "@/lib/types/harness";
import {
  postToolUseEditFixture,
  postToolUseFailureFixture,
  sessionEndFixture,
  sessionStartCompactFixture,
  sessionStartResumeFixture,
  sessionStartStartupFixture,
  stopFailureAuthenticationFixture,
  stopFailureRateLimitFixture,
  stopFixture,
  userPromptSubmitFixture,
} from "./claude-hook-fixtures";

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
  stopMetrics: HarnessStopMetrics = NO_METRICS,
  provider: AgentProviderKind = AgentProviderKind.ClaudeCode,
) {
  return mapClaudeHookEvent({
    event,
    receivedAt: RECEIVED_AT,
    agentSessionId: AGENT_SESSION_ID,
    worktreeId: WORKTREE_ID,
    sessionTurnCount: 3,
    stopMetrics,
    provider,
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
      await map(sessionStartStartupFixture, NO_METRICS, AgentProviderKind.Copilot)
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
    const result = await map(stopFixture, { durationMs: 4200, toolUseCount: 2 });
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
