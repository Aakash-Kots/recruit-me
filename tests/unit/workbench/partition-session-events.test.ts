import { describe, expect, test } from "vitest";
import { WORKBENCH_TERMINAL_COMMAND_MAX_CHARS } from "@/lib/constants/workbench";
import {
  AssessmentSessionEventKind,
  WorkbenchPane,
} from "@/lib/enums/workbench";
import { partitionSessionEvents } from "@/lib/helpers/workbench/partition-session-events";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ENVELOPE = {
  clientEventId: "0b7f3c8e-5d2a-4c1b-9e6f-1a2b3c4d5e6f",
  occurredAt: "2026-09-10T12:00:00.000Z",
};

const TERMINAL_COMMAND = {
  ...ENVELOPE,
  kind: AssessmentSessionEventKind.TerminalCommandExecuted,
  worktreeId: "worktree-1",
  agentSessionId: null,
  payload: {
    command: "bun test",
    commandTruncated: false,
    exitCode: 0,
    durationMs: 1_200,
  },
};

const PANEL_TOGGLED = {
  ...ENVELOPE,
  kind: AssessmentSessionEventKind.PanelToggled,
  worktreeId: null,
  agentSessionId: null,
  payload: { panel: WorkbenchPane.DiffPanel, open: true },
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("partitionSessionEvents", () => {
  test("valid events are kept and invalid ones only counted", () => {
    const result = partitionSessionEvents([
      TERMINAL_COMMAND,
      { ...ENVELOPE, kind: "made_up_kind", payload: {} },
      PANEL_TOGGLED,
      "not an object",
    ]);

    expect(result.events).toEqual([TERMINAL_COMMAND, PANEL_TOGGLED]);
    expect(result.rejectedCount).toBe(2);
  });

  test("a terminal command without a worktree is rejected", () => {
    const result = partitionSessionEvents([
      { ...TERMINAL_COMMAND, worktreeId: null },
    ]);

    expect(result).toEqual({ events: [], rejectedCount: 1 });
  });

  test("an oversize command is rejected, not truncated", () => {
    const result = partitionSessionEvents([
      {
        ...TERMINAL_COMMAND,
        payload: {
          ...TERMINAL_COMMAND.payload,
          command: "x".repeat(WORKBENCH_TERMINAL_COMMAND_MAX_CHARS + 1),
        },
      },
    ]);

    expect(result).toEqual({ events: [], rejectedCount: 1 });
  });

  // jsonb refuses both, and one would fail the whole insert with it.
  test("text jsonb cannot store is rejected", () => {
    const result = partitionSessionEvents([
      {
        ...TERMINAL_COMMAND,
        payload: { ...TERMINAL_COMMAND.payload, command: "echo \u0000" },
      },
      {
        ...TERMINAL_COMMAND,
        payload: { ...TERMINAL_COMMAND.payload, command: "echo \ud83d" },
      },
    ]);

    expect(result).toEqual({ events: [], rejectedCount: 2 });
  });

  test("a path that climbs out of the worktree is rejected", () => {
    const fileOpened = {
      ...ENVELOPE,
      kind: AssessmentSessionEventKind.FileOpened,
      worktreeId: "worktree-1",
      agentSessionId: null,
    };
    const result = partitionSessionEvents([
      { ...fileOpened, payload: { path: "src/index.ts" } },
      { ...fileOpened, payload: { path: "../secrets" } },
      { ...fileOpened, payload: { path: "/etc/passwd" } },
    ]);

    expect(result.events).toHaveLength(1);
    expect(result.rejectedCount).toBe(2);
  });

  test("a panel toggle names only a side pane", () => {
    const result = partitionSessionEvents([
      {
        ...PANEL_TOGGLED,
        payload: { panel: WorkbenchPane.Terminal, open: true },
      },
    ]);

    expect(result).toEqual({ events: [], rejectedCount: 1 });
  });

  test("an event with a malformed envelope is rejected", () => {
    const result = partitionSessionEvents([
      { ...TERMINAL_COMMAND, clientEventId: "not-a-uuid" },
      { ...TERMINAL_COMMAND, occurredAt: "yesterday" },
    ]);

    expect(result).toEqual({ events: [], rejectedCount: 2 });
  });
});
