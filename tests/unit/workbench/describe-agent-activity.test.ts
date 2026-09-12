import { describe, expect, test } from "vitest";
import {
  AgentHistoryStatus,
  AgentMessageKind,
  AgentSessionStatus,
  ToolUseStatus,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import { describeAgentActivity } from "@/lib/helpers/workbench/describe-agent-activity";
import type {
  AgentMessage,
  AgentSessionChatView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const IDLE_SESSION: AgentSessionChatView = {
  id: "as_1",
  worktreeId: "wt_main",
  title: "New session",
  status: AgentSessionStatus.Idle,
  queuePosition: null,
  isDriver: true,
  isInterrupting: false,
  messages: [],
  oldestLoadedOrdinal: null,
  historyStatus: AgentHistoryStatus.Idle,
  replayGeneration: 0,
  turnStartedAt: null,
  lastError: null,
  hasUnseenActivity: false,
  draft: { text: "", composeStartedAt: null, pastedCharCount: 0 },
};

const RUNNING_SESSION: AgentSessionChatView = {
  ...IDLE_SESSION,
  status: AgentSessionStatus.Running,
};

const RUNNING_BASH: AgentMessage = {
  kind: AgentMessageKind.ToolUse,
  id: "as_1:2",
  ordinal: 2,
  toolUseId: "tu_1",
  toolKind: WorkbenchToolKind.Bash,
  detail: {
    toolKind: WorkbenchToolKind.Bash,
    command: "bun run test",
    description: null,
  },
  status: ToolUseStatus.Running,
  output: null,
  durationMs: null,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("describeAgentActivity", () => {
  test("says nothing while no turn is open", () => {
    expect(describeAgentActivity(IDLE_SESSION)).toBe(null);
  });

  test("reports stopping ahead of everything else", () => {
    expect(
      describeAgentActivity({
        ...RUNNING_SESSION,
        isInterrupting: true,
        messages: [RUNNING_BASH],
      }),
    ).toBe("Stopping…");
  });

  test("counts the turns ahead of a queued session", () => {
    expect(
      describeAgentActivity({ ...RUNNING_SESSION, queuePosition: 1 }),
    ).toBe("Waiting for a free slot — 1 turn ahead");
    expect(
      describeAgentActivity({ ...RUNNING_SESSION, queuePosition: 3 }),
    ).toBe("Waiting for a free slot — 3 turns ahead");
  });

  test("names the running tool rather than the finished one", () => {
    const finishedRead: AgentMessage = {
      kind: AgentMessageKind.ToolUse,
      id: "as_1:1",
      ordinal: 1,
      toolUseId: "tu_0",
      toolKind: WorkbenchToolKind.FileRead,
      detail: { toolKind: WorkbenchToolKind.FileRead, path: "README.md" },
      status: ToolUseStatus.Succeeded,
      output: null,
      durationMs: 12,
    };

    expect(
      describeAgentActivity({
        ...RUNNING_SESSION,
        messages: [finishedRead, RUNNING_BASH],
      }),
    ).toBe("Running bun run test…");
  });

  test("shortens a long command to one line", () => {
    const longCommand = "echo ".concat("x".repeat(120));

    expect(
      describeAgentActivity({
        ...RUNNING_SESSION,
        messages: [
          {
            ...RUNNING_BASH,
            detail: {
              toolKind: WorkbenchToolKind.Bash,
              command: longCommand,
              description: null,
            },
          },
        ],
      }),
    ).toBe(`Running ${longCommand.slice(0, 60)}……`);
  });

  test("reports writing while text is still streaming", () => {
    expect(
      describeAgentActivity({
        ...RUNNING_SESSION,
        messages: [
          {
            kind: AgentMessageKind.AgentText,
            id: "as_1:3",
            ordinal: 3,
            markdown: "Looking at",
            isStreaming: true,
          },
        ],
      }),
    ).toBe("Writing…");
  });

  test("falls back to thinking when a turn has produced nothing yet", () => {
    expect(describeAgentActivity(RUNNING_SESSION)).toBe("Thinking…");
  });
});
