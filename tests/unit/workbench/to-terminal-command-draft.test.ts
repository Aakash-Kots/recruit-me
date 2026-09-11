import { describe, expect, test } from "vitest";
import {
  WORKBENCH_REDACTED_SECRET,
  WORKBENCH_TERMINAL_COMMAND_MAX_CHARS,
} from "@/lib/constants/workbench";
import {
  AssessmentSessionEventKind,
  DaemonIpcEventKind,
} from "@/lib/enums/workbench";
import { toTerminalCommandDraft } from "@/lib/helpers/workbench/to-terminal-command-draft";
import type { DaemonTerminalCommandIpcEvent } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STARTED_AT = Date.parse("2026-09-10T12:00:00.000Z");

const TERMINAL_COMMAND: DaemonTerminalCommandIpcEvent = {
  kind: DaemonIpcEventKind.TerminalCommand,
  ptyId: "worktree-1",
  commandBase64: Buffer.from("bun test").toString("base64"),
  exitCode: 1,
  startedAt: STARTED_AT,
  endedAt: STARTED_AT + 3_250,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toTerminalCommandDraft", () => {
  test("a command becomes a draft on its PTY's worktree, timed by the shell", () => {
    expect(toTerminalCommandDraft(TERMINAL_COMMAND)).toEqual({
      draft: {
        kind: AssessmentSessionEventKind.TerminalCommandExecuted,
        worktreeId: "worktree-1",
        agentSessionId: null,
        payload: {
          command: "bun test",
          commandTruncated: false,
          exitCode: 1,
          durationMs: 3_250,
        },
      },
      occurredAt: new Date(STARTED_AT),
    });
  });

  test("multi-byte UTF-8 survives the base64 round trip", () => {
    const { draft } = toTerminalCommandDraft({
      ...TERMINAL_COMMAND,
      commandBase64: Buffer.from("echo héllo 🚀").toString("base64"),
    });

    expect(draft.payload).toMatchObject({ command: "echo héllo 🚀" });
  });

  test("invalid UTF-8 decodes to replacement characters instead of throwing", () => {
    const { draft } = toTerminalCommandDraft({
      ...TERMINAL_COMMAND,
      commandBase64: Buffer.from([0x65, 0x63, 0xff, 0x68]).toString("base64"),
    });

    expect(draft.payload).toMatchObject({ command: "ec�h" });
  });

  test("a secret is redacted before it is recorded", () => {
    const { draft } = toTerminalCommandDraft({
      ...TERMINAL_COMMAND,
      commandBase64: Buffer.from(
        "GH_TOKEN=ghp_abcdefghijklmnopqrstuvwxyz0123 gh pr list",
      ).toString("base64"),
    });

    expect(draft.payload).toMatchObject({
      command: `GH_TOKEN=${WORKBENCH_REDACTED_SECRET} gh pr list`,
    });
  });

  test("a NUL byte is stripped rather than failing the insert", () => {
    const { draft } = toTerminalCommandDraft({
      ...TERMINAL_COMMAND,
      commandBase64: Buffer.from([0x6c, 0x00, 0x73]).toString("base64"),
    });

    expect(draft.payload).toMatchObject({ command: "ls" });
  });

  test("a long command is truncated to the cap and flagged", () => {
    const { draft } = toTerminalCommandDraft({
      ...TERMINAL_COMMAND,
      commandBase64: Buffer.from(
        "x".repeat(WORKBENCH_TERMINAL_COMMAND_MAX_CHARS + 10),
      ).toString("base64"),
    });

    expect(draft.payload).toMatchObject({
      command: "x".repeat(WORKBENCH_TERMINAL_COMMAND_MAX_CHARS),
      commandTruncated: true,
    });
  });

  test("the cut never splits a surrogate pair", () => {
    const command = `${"x".repeat(WORKBENCH_TERMINAL_COMMAND_MAX_CHARS - 1)}🚀tail`;
    const { draft } = toTerminalCommandDraft({
      ...TERMINAL_COMMAND,
      commandBase64: Buffer.from(command).toString("base64"),
    });

    expect(draft.payload).toMatchObject({
      command: "x".repeat(WORKBENCH_TERMINAL_COMMAND_MAX_CHARS - 1),
      commandTruncated: true,
    });
  });

  test("a shell clock that ran backwards records zero rather than a negative duration", () => {
    const { draft } = toTerminalCommandDraft({
      ...TERMINAL_COMMAND,
      endedAt: STARTED_AT - 500,
    });

    expect(draft.payload).toMatchObject({ durationMs: 0 });
  });
});
