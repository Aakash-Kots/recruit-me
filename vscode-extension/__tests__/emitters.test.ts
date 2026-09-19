import { describe, expect, test } from "bun:test";
import {
  HARNESS_AGENT_SAVE_SUPPRESSION_MS,
  HARNESS_DIFF_REVIEW_WINDOW_MS,
} from "@/lib/constants/harness";
import {
  WORKBENCH_TELEMETRY_MAX_DURATION_MS,
  WORKBENCH_TERMINAL_COMMAND_MAX_CHARS,
} from "@/lib/constants/workbench";
import {
  AssessmentSessionEventKind,
  DiffRefreshReason,
  DwellTransitionKind,
  IdleTransitionKind,
  TelemetrySurface,
} from "@/lib/enums/workbench";
import { toHeartbeatDraft } from "../emitters/presence.ts";
import { toIdleDraft } from "../emitters/idle.ts";
import { isAgentCausedSave, toFileSavedDraft } from "../emitters/saves.ts";
import { toTerminalCommandDraft } from "../emitters/terminal.ts";
import {
  resolveDiffStartedAfter,
  toDiffFileViewedDraft,
  toDiffPanelDwellDraft,
} from "../emitters/diffs.ts";

// /////////////////////////////////////////////
/* Presence */
// /////////////////////////////////////////////

describe("toHeartbeatDraft", () => {
  test("names the editor surface and carries presence", () => {
    const draft = toHeartbeatDraft({ visible: true, focused: false, worktreeId: "w1" });
    expect(draft).toEqual({
      kind: AssessmentSessionEventKind.WorkbenchHeartbeat,
      worktreeId: "w1",
      agentSessionId: null,
      payload: { visible: true, focused: false, activeSurface: TelemetrySurface.Editor },
    });
  });

  test("allows a null worktree before the first identity poll", () => {
    const draft = toHeartbeatDraft({ visible: true, focused: true, worktreeId: null });
    expect(draft.worktreeId).toBeNull();
  });
});

// /////////////////////////////////////////////
/* Idle */
// /////////////////////////////////////////////

describe("toIdleDraft", () => {
  test("maps a started crossing to idle_started at the true moment", () => {
    const { draft, occurredAt } = toIdleDraft(
      { kind: IdleTransitionKind.Started, at: 1_000, thresholdMs: 60_000 },
      "w1",
    );
    expect(draft.kind).toBe(AssessmentSessionEventKind.IdleStarted);
    expect(draft.payload).toEqual({ thresholdMs: 60_000 });
    expect(occurredAt.getTime()).toBe(1_000);
  });

  test("maps an ended crossing to idle_ended with its span", () => {
    const { draft } = toIdleDraft(
      { kind: IdleTransitionKind.Ended, at: 5_000, idleMs: 4_000 },
      null,
    );
    expect(draft.kind).toBe(AssessmentSessionEventKind.IdleEnded);
    expect(draft.payload).toEqual({ idleMs: 4_000 });
  });
});

// /////////////////////////////////////////////
/* Saves */
// /////////////////////////////////////////////

describe("isAgentCausedSave", () => {
  const path = "src/index.ts";
  const writeAt = new Date(10_000).toISOString();

  test("suppresses a save within the window of a same-path agent write", () => {
    expect(
      isAgentCausedSave({
        path,
        savedAtMs: 10_000 + HARNESS_AGENT_SAVE_SUPPRESSION_MS,
        recentAgentFileWrites: [{ path, at: writeAt }],
      }),
    ).toBe(true);
  });

  test("keeps a save just outside the window", () => {
    expect(
      isAgentCausedSave({
        path,
        savedAtMs: 10_000 + HARNESS_AGENT_SAVE_SUPPRESSION_MS + 1,
        recentAgentFileWrites: [{ path, at: writeAt }],
      }),
    ).toBe(false);
  });

  test("keeps a save on a different path even within the window", () => {
    expect(
      isAgentCausedSave({
        path,
        savedAtMs: 10_000,
        recentAgentFileWrites: [{ path: "src/other.ts", at: writeAt }],
      }),
    ).toBe(false);
  });
});

describe("toFileSavedDraft", () => {
  test("counts the lines the save changed", () => {
    const draft = toFileSavedDraft({
      path: "a.ts",
      previousContent: "one\ntwo\nthree",
      nextContent: "one\nTWO\nthree\nfour",
      worktreeId: "w1",
    });
    expect(draft.kind).toBe(AssessmentSessionEventKind.FileSaved);
    expect(draft.payload).toEqual({ path: "a.ts", linesAdded: 3, linesRemoved: 2 });
  });
});

// /////////////////////////////////////////////
/* Terminal */
// /////////////////////////////////////////////

describe("toTerminalCommandDraft", () => {
  test("redacts a secret and clamps the duration", () => {
    const { draft, occurredAt } = toTerminalCommandDraft({
      command: "curl -H 'Authorization: Bearer sk-ant-secret-value'",
      exitCode: 0,
      startedAtMs: 1_000,
      endedAtMs: 1_000 + WORKBENCH_TELEMETRY_MAX_DURATION_MS + 5_000,
      worktreeId: "w1",
    });
    expect(draft.kind).toBe(AssessmentSessionEventKind.TerminalCommandExecuted);
    if (draft.kind !== AssessmentSessionEventKind.TerminalCommandExecuted) return;
    expect(draft.payload.command).toContain("[redacted]");
    expect(draft.payload.command).not.toContain("sk-ant-secret-value");
    expect(draft.payload.durationMs).toBe(WORKBENCH_TELEMETRY_MAX_DURATION_MS);
    expect(draft.payload.exitCode).toBe(0);
    expect(occurredAt.getTime()).toBe(1_000);
  });

  test("flags and cuts a command past the length cap", () => {
    const { draft } = toTerminalCommandDraft({
      command: "a".repeat(WORKBENCH_TERMINAL_COMMAND_MAX_CHARS + 100),
      exitCode: null,
      startedAtMs: 0,
      endedAtMs: 10,
      worktreeId: "w1",
    });
    if (draft.kind !== AssessmentSessionEventKind.TerminalCommandExecuted) return;
    expect(draft.payload.commandTruncated).toBe(true);
    expect(draft.payload.command.length).toBe(WORKBENCH_TERMINAL_COMMAND_MAX_CHARS);
  });
});

// /////////////////////////////////////////////
/* Diffs */
// /////////////////////////////////////////////

describe("resolveDiffStartedAfter", () => {
  const turnAt = new Date(100_000).toISOString();

  test("tags a dwell that opened within the window after a turn", () => {
    expect(
      resolveDiffStartedAfter({
        dwellStartedAtMs: 100_000 + HARNESS_DIFF_REVIEW_WINDOW_MS,
        lastTurnCompletedAt: turnAt,
      }),
    ).toBe(DiffRefreshReason.TurnCompleted);
  });

  test("leaves a dwell past the window untagged", () => {
    expect(
      resolveDiffStartedAfter({
        dwellStartedAtMs: 100_000 + HARNESS_DIFF_REVIEW_WINDOW_MS + 1,
        lastTurnCompletedAt: turnAt,
      }),
    ).toBeNull();
  });

  test("leaves a dwell that began before the turn untagged", () => {
    expect(
      resolveDiffStartedAfter({
        dwellStartedAtMs: 99_000,
        lastTurnCompletedAt: turnAt,
      }),
    ).toBeNull();
  });

  test("is untagged when no turn has completed", () => {
    expect(
      resolveDiffStartedAfter({ dwellStartedAtMs: 100_000, lastTurnCompletedAt: null }),
    ).toBeNull();
  });
});

describe("toDiffPanelDwellDraft", () => {
  test("tags the segment by when it started, not when it ended", () => {
    const turnAt = new Date(100_000).toISOString();
    const { draft } = toDiffPanelDwellDraft({
      transition: { kind: DwellTransitionKind.Ended, at: 130_000, dwellMs: 30_000 },
      worktreeId: "w1",
      lastTurnCompletedAt: turnAt,
    });
    expect(draft.kind).toBe(AssessmentSessionEventKind.DiffPanelDwell);
    expect(draft.payload).toEqual({
      ms: 30_000,
      startedAfter: DiffRefreshReason.TurnCompleted,
    });
  });
});

describe("toDiffFileViewedDraft", () => {
  test("carries the reviewed path and dwell length", () => {
    const { draft, occurredAt } = toDiffFileViewedDraft({
      transition: { kind: DwellTransitionKind.Ended, at: 50_000, dwellMs: 8_000 },
      worktreeId: "w1",
      path: "src/app.ts",
    });
    expect(draft.kind).toBe(AssessmentSessionEventKind.DiffFileViewed);
    expect(draft.payload).toEqual({ path: "src/app.ts", ms: 8_000 });
    expect(occurredAt.getTime()).toBe(50_000);
  });
});
