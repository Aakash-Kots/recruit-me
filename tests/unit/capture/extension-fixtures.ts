import { AssessmentSessionEventKind, DiffRefreshReason } from "@/lib/enums/workbench";
import type { HarnessExtensionEvent } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Shaped as the editor extension posts each kind; a scenario restamps
// `occurredAt` and, when a kind repeats, `clientEventId`.
const OCCURRED_AT = "2026-10-04T10:00:00.000Z";
const WORKTREE_ID = "f".repeat(64);

/** A manual save of the file the agent's fixture turn edits. */
export const extensionFileSavedFixture: HarnessExtensionEvent = {
  clientEventId: "0b5f8a3e-1c2d-4e6f-8a9b-0c1d2e3f4a01",
  occurredAt: OCCURRED_AT,
  kind: AssessmentSessionEventKind.FileSaved,
  worktreeId: WORKTREE_ID,
  agentSessionId: null,
  payload: { path: "src/queue.ts", linesAdded: 1, linesRemoved: 1 },
};

/** A test run in the editor's own terminal. */
export const extensionTerminalCommandFixture: HarnessExtensionEvent = {
  clientEventId: "0b5f8a3e-1c2d-4e6f-8a9b-0c1d2e3f4a02",
  occurredAt: OCCURRED_AT,
  kind: AssessmentSessionEventKind.TerminalCommandExecuted,
  worktreeId: WORKTREE_ID,
  agentSessionId: null,
  payload: {
    command: "bun test",
    commandTruncated: false,
    exitCode: 0,
    durationMs: 4_000,
  },
};

/** The editor going quiet past its idle threshold. */
export const extensionIdleStartedFixture: HarnessExtensionEvent = {
  clientEventId: "0b5f8a3e-1c2d-4e6f-8a9b-0c1d2e3f4a03",
  occurredAt: OCCURRED_AT,
  kind: AssessmentSessionEventKind.IdleStarted,
  worktreeId: null,
  agentSessionId: null,
  payload: { thresholdMs: 60_000 },
};

/** The editor waking from an idle spell. */
export const extensionIdleEndedFixture: HarnessExtensionEvent = {
  clientEventId: "0b5f8a3e-1c2d-4e6f-8a9b-0c1d2e3f4a04",
  occurredAt: OCCURRED_AT,
  kind: AssessmentSessionEventKind.IdleEnded,
  worktreeId: null,
  agentSessionId: null,
  payload: { idleMs: 90_000 },
};

/** A look at the whole diff panel after a turn. */
export const extensionDiffPanelDwellFixture: HarnessExtensionEvent = {
  clientEventId: "0b5f8a3e-1c2d-4e6f-8a9b-0c1d2e3f4a05",
  occurredAt: OCCURRED_AT,
  kind: AssessmentSessionEventKind.DiffPanelDwell,
  worktreeId: WORKTREE_ID,
  agentSessionId: null,
  payload: { ms: 5_000, startedAfter: DiffRefreshReason.TurnCompleted },
};

/** A look at one file in the diff panel. */
export const extensionDiffFileViewedFixture: HarnessExtensionEvent = {
  clientEventId: "0b5f8a3e-1c2d-4e6f-8a9b-0c1d2e3f4a06",
  occurredAt: OCCURRED_AT,
  kind: AssessmentSessionEventKind.DiffFileViewed,
  worktreeId: WORKTREE_ID,
  agentSessionId: null,
  payload: { path: "src/queue.ts", ms: 2_000 },
};
