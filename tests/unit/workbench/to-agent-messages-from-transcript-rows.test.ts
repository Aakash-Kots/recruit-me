import { describe, expect, test } from "vitest";
import {
  AgentMessageKind,
  AgentMessageRole,
  AgentSystemNoteKind,
  AgentSystemNoteViewKind,
  AgentTranscriptEntryKind,
  AgentTurnErrorKind,
  AgentTurnOutcome,
  ToolUseStatus,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import { toAgentMessagesFromTranscriptRows } from "@/lib/helpers/workbench/to-agent-messages-from-transcript-rows";
import type { AgentTranscriptEntry } from "@/lib/schemas";
import type { AgentTranscriptRow } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const SESSION_ID = "as_1";

function row(
  ordinal: number,
  role: AgentMessageRole,
  entry: AgentTranscriptEntry,
): AgentTranscriptRow {
  return {
    ordinal,
    role,
    occurredAt: new Date(1_700_000_000_000 + ordinal),
    entry,
  };
}

const turnResult = (
  outcome: AgentTurnOutcome,
  errorKind: AgentTurnErrorKind | null,
): AgentTranscriptEntry => ({
  kind: AgentTranscriptEntryKind.TurnResult,
  outcome,
  errorKind,
  durationMs: 1200,
  msToFirstToken: 300,
  inputTokens: 10,
  outputTokens: 20,
  reportedCostNanoUsd: null,
  toolUseCount: 1,
  providerSessionId: null,
});

const toolUse: AgentTranscriptEntry = {
  kind: AgentTranscriptEntryKind.ToolUse,
  toolUseId: "tu_1",
  toolName: "Bash",
  toolKind: WorkbenchToolKind.Bash,
  detail: {
    toolKind: WorkbenchToolKind.Bash,
    command: "bun test",
    description: null,
  },
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toAgentMessagesFromTranscriptRows", () => {
  test("maps prompts, assistant text, and tool uses to their message kinds", () => {
    const messages = toAgentMessagesFromTranscriptRows({
      agentSessionId: SESSION_ID,
      rows: [
        row(1, AgentMessageRole.User, {
          kind: AgentTranscriptEntryKind.UserPrompt,
          text: "run the tests",
        }),
        row(2, AgentMessageRole.Assistant, {
          kind: AgentTranscriptEntryKind.AssistantText,
          text: "Running them now.",
          isPartial: false,
        }),
        row(3, AgentMessageRole.Assistant, toolUse),
      ],
    });

    expect(messages.map((message) => message.kind)).toEqual([
      AgentMessageKind.UserPrompt,
      AgentMessageKind.AgentText,
      AgentMessageKind.ToolUse,
    ]);
    expect(messages[0]).toMatchObject({
      id: "as_1:1",
      text: "run the tests",
      isPending: false,
    });
    expect(messages[1]).toMatchObject({
      markdown: "Running them now.",
      isStreaming: false,
    });
    expect(messages[2]).toMatchObject({
      toolUseId: "tu_1",
      status: ToolUseStatus.Running,
      output: null,
    });
  });

  test("a tool result completes its tool use instead of becoming a message", () => {
    const messages = toAgentMessagesFromTranscriptRows({
      agentSessionId: SESSION_ID,
      rows: [
        row(1, AgentMessageRole.Assistant, toolUse),
        row(2, AgentMessageRole.Tool, {
          kind: AgentTranscriptEntryKind.ToolResult,
          toolUseId: "tu_1",
          isError: true,
          output: { text: "1 failed", omittedChars: 0 },
          durationMs: 800,
        }),
      ],
    });

    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      kind: AgentMessageKind.ToolUse,
      status: ToolUseStatus.Failed,
      output: { text: "1 failed", omittedChars: 0 },
      durationMs: 800,
    });
  });

  test("folds rows oldest-first whatever order the pages arrived in", () => {
    const messages = toAgentMessagesFromTranscriptRows({
      agentSessionId: SESSION_ID,
      rows: [
        row(2, AgentMessageRole.Tool, {
          kind: AgentTranscriptEntryKind.ToolResult,
          toolUseId: "tu_1",
          isError: false,
          output: { text: "ok", omittedChars: 0 },
          durationMs: 5,
        }),
        row(1, AgentMessageRole.Assistant, toolUse),
      ],
    });

    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ status: ToolUseStatus.Succeeded });
  });

  test("an interrupted or failed turn leaves a note; a completed one leaves nothing", () => {
    const messages = toAgentMessagesFromTranscriptRows({
      agentSessionId: SESSION_ID,
      rows: [
        row(
          1,
          AgentMessageRole.System,
          turnResult(AgentTurnOutcome.Completed, null),
        ),
        row(
          2,
          AgentMessageRole.System,
          turnResult(AgentTurnOutcome.Interrupted, null),
        ),
        row(
          3,
          AgentMessageRole.System,
          turnResult(AgentTurnOutcome.Failed, AgentTurnErrorKind.RateLimited),
        ),
        row(4, AgentMessageRole.System, {
          kind: AgentTranscriptEntryKind.SystemNote,
          note: AgentSystemNoteKind.SandboxRecreated,
        }),
      ],
    });

    expect(messages).toEqual([
      {
        kind: AgentMessageKind.SystemNote,
        id: "as_1:2",
        ordinal: 2,
        note: { kind: AgentSystemNoteViewKind.TurnInterrupted },
      },
      {
        kind: AgentMessageKind.SystemNote,
        id: "as_1:3",
        ordinal: 3,
        note: {
          kind: AgentSystemNoteViewKind.TurnFailed,
          errorKind: AgentTurnErrorKind.RateLimited,
        },
      },
      {
        kind: AgentMessageKind.SystemNote,
        id: "as_1:4",
        ordinal: 4,
        note: { kind: AgentSystemNoteViewKind.SandboxRecreated },
      },
    ]);
  });

  test("renders the redacted-on-device note the CLI's server insert reserves at ordinal -1", () => {
    const messages = toAgentMessagesFromTranscriptRows({
      agentSessionId: SESSION_ID,
      rows: [
        row(0, AgentMessageRole.User, {
          kind: AgentTranscriptEntryKind.UserPrompt,
          text: "hi",
        }),
        row(-1, AgentMessageRole.System, {
          kind: AgentTranscriptEntryKind.SystemNote,
          note: AgentSystemNoteKind.RedactedOnDevice,
        }),
      ],
    });

    // The reserved negative ordinal sorts the note to the front of the session.
    expect(messages[0]).toEqual({
      kind: AgentMessageKind.SystemNote,
      id: "as_1:-1",
      ordinal: -1,
      note: { kind: AgentSystemNoteViewKind.RedactedOnDevice },
    });
  });
});
