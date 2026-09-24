import { describe, expect, test } from "vitest";
import {
  WORKBENCH_ACTIVE_HEARTBEAT_GAP_MS,
  WORKBENCH_REVIEW_MIN_DWELL_MS,
} from "@/lib/constants/workbench";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import { ClaudePermissionMode, CodeEditStatus } from "@/lib/enums/harness";
import {
  AgentTurnErrorKind,
  AssessmentSessionEventKind,
  ContextCompactionPhase,
  DiffRefreshReason,
  SessionEventSource,
  WorkbenchToolKind,
} from "@/lib/enums/workbench";
import { computeWorkbenchMetrics } from "@/lib/helpers/workbench/compute-workbench-metrics";
import type {
  ComputeWorkbenchMetricsInput,
  StoredSessionEvent,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BASE_MS = Date.parse("2026-09-12T10:00:00.000Z");
const WORKTREE_ID = "worktree-main";

// An own-harness run under the V5 disclosure, the only input the full-hook-set fields count for.
const FULL_HOOK_SET: Partial<ComputeWorkbenchMetricsInput> = {
  presentSources: [SessionEventSource.Harness],
  heartbeatSources: [],
  disclosureVersion: AssessmentDisclosureVersion.V5,
};

// The same run under V6, the first disclosure that promises the edit ledger.
const EDIT_LEDGER: Partial<ComputeWorkbenchMetricsInput> = {
  ...FULL_HOOK_SET,
  disclosureVersion: AssessmentDisclosureVersion.V6,
  codeEditStatusCounts: [
    { status: CodeEditStatus.Applied, count: 5 },
    { status: CodeEditStatus.Rejected, count: 2 },
    { status: CodeEditStatus.Modified, count: 1 },
  ],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** A stored event of any kind, timed relative to the fixture base. */
function event<K extends AssessmentSessionEventKind>(input: {
  kind: K;
  atMs: number;
  agentSessionId?: string;
  payload: Extract<StoredSessionEvent, { kind: K }>["payload"];
}): StoredSessionEvent {
  const occurredAt = new Date(BASE_MS + input.atMs);
  return {
    kind: input.kind,
    worktreeId: WORKTREE_ID,
    agentSessionId: input.agentSessionId ?? null,
    payload: input.payload,
    occurredAt,
    receivedAt: occurredAt,
  } as StoredSessionEvent;
}

function heartbeat(atMs: number): StoredSessionEvent {
  return event({
    kind: AssessmentSessionEventKind.WorkbenchHeartbeat,
    atMs,
    payload: { visible: true, focused: true, activeSurface: null },
  });
}

function prompt(input: {
  atMs: number;
  agentSessionId: string;
  charCount: number;
}): StoredSessionEvent {
  return event({
    kind: AssessmentSessionEventKind.PromptSubmitted,
    atMs: input.atMs,
    agentSessionId: input.agentSessionId,
    payload: {
      text: "prompt",
      textTruncated: false,
      charCount: input.charCount,
      wordCount: 1,
      composeMs: 0,
      pastedCharCount: 0,
    },
  });
}

function turnCompleted(atMs: number): StoredSessionEvent {
  return event({
    kind: AssessmentSessionEventKind.AgentTurnCompleted,
    atMs,
    agentSessionId: "session-a",
    payload: {
      durationMs: 1_000,
      msToFirstToken: 100,
      inputTokens: 10,
      outputTokens: 20,
      reportedCostNanoUsd: null,
      toolUseCount: 0,
    },
  });
}

function toolUsed(input: {
  atMs: number;
  agentSessionId: string;
}): StoredSessionEvent {
  return event({
    kind: AssessmentSessionEventKind.AgentToolUsed,
    atMs: input.atMs,
    agentSessionId: input.agentSessionId,
    payload: {
      toolName: "Read",
      toolKind: WorkbenchToolKind.FileRead,
      path: null,
      durationMs: 10,
      isError: false,
    },
  });
}

function childTurnCompleted(input: {
  atMs: number;
  agentSessionId: string;
}): StoredSessionEvent {
  return event({
    kind: AssessmentSessionEventKind.AgentTurnCompleted,
    atMs: input.atMs,
    agentSessionId: input.agentSessionId,
    payload: {
      durationMs: 1_000,
      msToFirstToken: null,
      inputTokens: 0,
      outputTokens: 0,
      reportedCostNanoUsd: null,
      toolUseCount: 2,
    },
  });
}

function planModePrompt(atMs: number): StoredSessionEvent {
  return event({
    kind: AssessmentSessionEventKind.PromptSubmitted,
    atMs,
    agentSessionId: "session-a",
    payload: {
      text: "plan it",
      textTruncated: false,
      charCount: 7,
      wordCount: 2,
      composeMs: 0,
      pastedCharCount: 0,
      permissionMode: ClaudePermissionMode.Plan,
    },
  });
}

function compaction(input: {
  atMs: number;
  phase: ContextCompactionPhase;
}): StoredSessionEvent {
  return event({
    kind: AssessmentSessionEventKind.ContextCompacted,
    atMs: input.atMs,
    agentSessionId: "session-a",
    payload: {
      phase: input.phase,
      trigger: "manual",
      durationMs: null,
      summaryChars: null,
      hadCustomInstructions: null,
    },
  });
}

function dwell(input: {
  atMs: number;
  ms: number;
  startedAfter: DiffRefreshReason | null;
}): StoredSessionEvent {
  return event({
    kind: AssessmentSessionEventKind.DiffPanelDwell,
    atMs: input.atMs,
    payload: { ms: input.ms, startedAfter: input.startedAfter },
  });
}

// Defaults to a workbench assessment's sources present, so browser- and
// daemon-derived fields keep their pre-provenance values unless a test overrides.
/** The full input with the given events and everything else empty. */
function inputOf(
  events: StoredSessionEvent[],
  overrides: Partial<ComputeWorkbenchMetricsInput> = {},
): ComputeWorkbenchMetricsInput {
  return {
    events,
    prompts: [],
    countedCommitShas: [],
    sessionCount: 0,
    subagentTypeBySessionId: new Map(),
    worktreeCount: 0,
    presentSources: [SessionEventSource.Browser, SessionEventSource.Daemon],
    heartbeatSources: [SessionEventSource.Browser],
    codeEditStatusCounts: [],
    disclosureVersion: AssessmentDisclosureVersion.V4,
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("computeWorkbenchMetrics", () => {
  test("an empty assessment is all zeros and nulls, and never throws", () => {
    const metrics = computeWorkbenchMetrics(inputOf([]));

    expect(metrics.promptCount).toBe(0);
    expect(metrics.activeMs).toBe(0);
    expect(metrics.idleMs).toBe(0);
    expect(metrics.medianPromptGapMs).toBeNull();
    expect(metrics.medianPromptChars).toBeNull();
    expect(metrics.reviewAfterTurnRate).toBeNull();
    expect(metrics.workbenchCommitShare).toBeNull();
    expect(metrics.promptQualityMean).toBeNull();
    expect(metrics.firstActivityAt).toBeNull();
    expect(metrics.lastActivityAt).toBeNull();
    expect(metrics.computedThroughReceivedAt).toBeNull();
  });

  test("prompt gaps are measured within a session, never across sessions", () => {
    // Session A: gaps of 1s and 3s. Session B: one prompt, no gap. The cross-session
    // jump from A's last prompt to B's must not be counted.
    const metrics = computeWorkbenchMetrics(
      inputOf([
        prompt({ atMs: 0, agentSessionId: "a", charCount: 10 }),
        prompt({ atMs: 1_000, agentSessionId: "a", charCount: 20 }),
        prompt({ atMs: 4_000, agentSessionId: "a", charCount: 30 }),
        prompt({ atMs: 100_000, agentSessionId: "b", charCount: 40 }),
      ]),
    );

    expect(metrics.promptCount).toBe(4);
    // Gaps [1000, 3000] → median 2000.
    expect(metrics.medianPromptGapMs).toBe(2_000);
    // Char counts [10, 20, 30, 40] → median 25.
    expect(metrics.medianPromptChars).toBe(25);
  });

  test("a single prompt yields no gap", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf([prompt({ atMs: 0, agentSessionId: "a", charCount: 12 })]),
    );

    expect(metrics.promptCount).toBe(1);
    expect(metrics.medianPromptGapMs).toBeNull();
    expect(metrics.medianPromptChars).toBe(12);
  });

  test("active time caps a hidden gap and subtracts the idle window", () => {
    // Heartbeats at 0, 15s, 30s, then a long hidden gap, then 10min, 10min15s.
    // The two 15s gaps count in full; the long gap caps at the away threshold;
    // the last 15s gap counts. Then the idle window is subtracted.
    const metrics = computeWorkbenchMetrics(
      inputOf([
        heartbeat(0),
        heartbeat(15_000),
        heartbeat(30_000),
        heartbeat(600_000),
        heartbeat(615_000),
        event({
          kind: AssessmentSessionEventKind.IdleEnded,
          atMs: 620_000,
          payload: { idleMs: 20_000 },
        }),
      ]),
    );

    const presentMs = 15_000 + 15_000 + WORKBENCH_ACTIVE_HEARTBEAT_GAP_MS + 15_000;
    expect(metrics.idleMs).toBe(20_000);
    expect(metrics.activeMs).toBe(presentMs - 20_000);
  });

  test("active time never goes negative when idle exceeds present", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf([
        heartbeat(0),
        heartbeat(15_000),
        event({
          kind: AssessmentSessionEventKind.IdleEnded,
          atMs: 20_000,
          payload: { idleMs: 999_999 },
        }),
      ]),
    );

    expect(metrics.activeMs).toBe(0);
  });

  test("review-after-turn rate counts only qualifying post-turn dwells and caps at 1", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf([
        turnCompleted(0),
        turnCompleted(10_000),
        // Qualifies: after a turn and long enough.
        dwell({
          atMs: 1_000,
          ms: WORKBENCH_REVIEW_MIN_DWELL_MS,
          startedAfter: DiffRefreshReason.TurnCompleted,
        }),
        // Too short.
        dwell({
          atMs: 2_000,
          ms: WORKBENCH_REVIEW_MIN_DWELL_MS - 1,
          startedAfter: DiffRefreshReason.TurnCompleted,
        }),
        // Not started after a turn.
        dwell({
          atMs: 3_000,
          ms: WORKBENCH_REVIEW_MIN_DWELL_MS + 5_000,
          startedAfter: DiffRefreshReason.Manual,
        }),
      ]),
    );

    expect(metrics.agentTurnCount).toBe(2);
    expect(metrics.diffReviewCount).toBe(3);
    expect(metrics.diffReviewMs).toBe(
      WORKBENCH_REVIEW_MIN_DWELL_MS +
        (WORKBENCH_REVIEW_MIN_DWELL_MS - 1) +
        (WORKBENCH_REVIEW_MIN_DWELL_MS + 5_000),
    );
    // One qualifying dwell over two turns.
    expect(metrics.reviewAfterTurnRate).toBe(0.5);
  });

  test("review-after-turn rate is null when no turn completed", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf([
        dwell({
          atMs: 0,
          ms: WORKBENCH_REVIEW_MIN_DWELL_MS + 1_000,
          startedAfter: DiffRefreshReason.TurnCompleted,
        }),
      ]),
    );

    expect(metrics.reviewAfterTurnRate).toBeNull();
  });

  test("more qualifying dwells than turns still caps the rate at 1", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf([
        turnCompleted(0),
        dwell({
          atMs: 1_000,
          ms: WORKBENCH_REVIEW_MIN_DWELL_MS,
          startedAfter: DiffRefreshReason.TurnCompleted,
        }),
        dwell({
          atMs: 2_000,
          ms: WORKBENCH_REVIEW_MIN_DWELL_MS,
          startedAfter: DiffRefreshReason.TurnCompleted,
        }),
      ]),
    );

    expect(metrics.reviewAfterTurnRate).toBe(1);
  });

  test("commit share counts distinct pushed SHAs that are counted commits", () => {
    const pushedFirst = "a".repeat(40);
    const pushedSecond = "b".repeat(40);
    const neverPushed = "c".repeat(40);
    const foreign = "d".repeat(40);

    const metrics = computeWorkbenchMetrics(
      inputOf(
        [
          event({
            kind: AssessmentSessionEventKind.BranchPushed,
            atMs: 0,
            payload: {
              branch: "workbench/x",
              headSha: pushedFirst,
              previousRemoteSha: null,
              // A repeated SHA across pushes must not double-count; a foreign SHA
              // not among the counted commits must not count either.
              pushedShas: [pushedFirst, pushedSecond, pushedFirst, foreign],
              shasTruncated: false,
            },
          }),
        ],
        { countedCommitShas: [pushedFirst, pushedSecond, neverPushed] },
      ),
    );

    // 2 of 3 counted commits were pushed from the workbench.
    expect(metrics.workbenchCommitShare).toBeCloseTo(2 / 3);
  });

  test("commit share is null when there are no counted commits", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf([
        event({
          kind: AssessmentSessionEventKind.BranchPushed,
          atMs: 0,
          payload: {
            branch: "workbench/x",
            headSha: "a".repeat(40),
            previousRemoteSha: null,
            pushedShas: ["a".repeat(40)],
            shasTruncated: false,
          },
        }),
      ]),
    );

    expect(metrics.workbenchCommitShare).toBeNull();
  });

  test("counts, sums, and activity bounds fold across kinds", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf(
        [
          event({
            kind: AssessmentSessionEventKind.AgentTurnInterrupted,
            atMs: 0,
            agentSessionId: "a",
            payload: { durationMs: 500 },
          }),
          event({
            kind: AssessmentSessionEventKind.AgentTurnFailed,
            atMs: 1_000,
            agentSessionId: "a",
            payload: {
              errorKind: AgentTurnErrorKind.ExecutionError,
              durationMs: 100,
            },
          }),
          event({
            kind: AssessmentSessionEventKind.AgentToolUsed,
            atMs: 2_000,
            agentSessionId: "a",
            payload: {
              toolName: "Edit",
              toolKind: WorkbenchToolKind.FileEdit,
              path: "src/x.ts",
              durationMs: 10,
              isError: false,
            },
          }),
          event({
            kind: AssessmentSessionEventKind.FileSaved,
            atMs: 3_000,
            payload: { path: "src/x.ts", linesAdded: 4, linesRemoved: 2 },
          }),
          event({
            kind: AssessmentSessionEventKind.TerminalCommandExecuted,
            atMs: 4_000,
            payload: {
              command: "bun test",
              commandTruncated: false,
              exitCode: 0,
              durationMs: 900,
            },
          }),
        ],
        { sessionCount: 2, worktreeCount: 3 },
      ),
    );

    expect(metrics.interruptCount).toBe(1);
    expect(metrics.failedTurnCount).toBe(1);
    expect(metrics.toolUseCount).toBe(1);
    expect(metrics.manualSaveCount).toBe(1);
    expect(metrics.manualLinesChanged).toBe(6);
    expect(metrics.terminalCommandCount).toBe(1);
    expect(metrics.sessionCount).toBe(2);
    expect(metrics.worktreeCount).toBe(3);
    expect(metrics.firstActivityAt).toEqual(new Date(BASE_MS));
    expect(metrics.lastActivityAt).toEqual(new Date(BASE_MS + 4_000));
    expect(metrics.computedThroughReceivedAt).toEqual(new Date(BASE_MS + 4_000));
  });

  test("prompt quality is the mean of scored prompts, ignoring the unscored", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf([], {
        prompts: [
          { qualityScore: 4 },
          { qualityScore: null },
          { qualityScore: 2 },
        ],
      }),
    );

    expect(metrics.promptQualityMean).toBe(3);
  });
});

// A field a source never reported must read as "not observed" (null), never a
// self-reported zero. Own-harness pushes without a browser or a daemon-derived
// commit share, so those fields are nulled for the recruiter view.
describe("computeWorkbenchMetrics provenance", () => {
  const COMMIT_SHA = "a".repeat(40);

  const PROVENANCE_EVENTS: StoredSessionEvent[] = [
    heartbeat(0),
    heartbeat(5_000),
    dwell({ atMs: 6_000, ms: 3_000, startedAfter: null }),
    event({
      kind: AssessmentSessionEventKind.BranchPushed,
      atMs: 7_000,
      payload: {
        branch: "workbench/x",
        headSha: COMMIT_SHA,
        previousRemoteSha: null,
        pushedShas: [COMMIT_SHA],
        shasTruncated: false,
      },
    }),
  ];

  const COMMIT_OVERRIDE = { countedCommitShas: [COMMIT_SHA] };

  test("with both sources present the browser and commit fields stay real numbers", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf(PROVENANCE_EVENTS, COMMIT_OVERRIDE),
    );

    expect(metrics.activeMs).toBeGreaterThan(0);
    expect(metrics.idleMs).toBe(0);
    expect(metrics.diffReviewMs).toBe(3_000);
    expect(metrics.diffReviewCount).toBe(1);
    expect(metrics.workbenchCommitShare).toBe(1);
  });

  test("no heartbeat source nulls every presence-derived field but keeps commit share", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf(PROVENANCE_EVENTS, {
        ...COMMIT_OVERRIDE,
        presentSources: [SessionEventSource.Daemon],
        heartbeatSources: [],
      }),
    );

    expect(metrics.activeMs).toBeNull();
    expect(metrics.idleMs).toBeNull();
    expect(metrics.diffReviewMs).toBeNull();
    expect(metrics.diffReviewCount).toBeNull();
    expect(metrics.reviewAfterTurnRate).toBeNull();
    expect(metrics.workbenchCommitShare).toBe(1);
  });

  test("no daemon source nulls commit share but keeps presence-derived fields", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf(PROVENANCE_EVENTS, {
        ...COMMIT_OVERRIDE,
        presentSources: [SessionEventSource.Browser],
      }),
    );

    expect(metrics.workbenchCommitShare).toBeNull();
    expect(metrics.activeMs).toBeGreaterThan(0);
    expect(metrics.diffReviewMs).toBe(3_000);
  });

  test("a harness heartbeat turns the presence group on for an own-harness run", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf(PROVENANCE_EVENTS, {
        presentSources: [SessionEventSource.Harness],
        heartbeatSources: [SessionEventSource.Harness],
      }),
    );

    expect(metrics.activeMs).toBeGreaterThan(0);
    expect(metrics.diffReviewMs).toBe(3_000);
    expect(metrics.diffReviewCount).toBe(1);
    // Own-harness commits arrive via the GitHub App, not the daemon, so the share stays null.
    expect(metrics.workbenchCommitShare).toBeNull();
  });

  test("a hooks-only own-harness run with no heartbeat leaves the presence group null", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf(PROVENANCE_EVENTS, {
        presentSources: [SessionEventSource.Harness],
        heartbeatSources: [],
      }),
    );

    expect(metrics.activeMs).toBeNull();
    expect(metrics.idleMs).toBeNull();
    expect(metrics.diffReviewMs).toBeNull();
    expect(metrics.reviewAfterTurnRate).toBeNull();
  });

  test("a sub-agent's turns and tools are kept out of the candidate's counts", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf(
        [
          prompt({ atMs: 0, agentSessionId: "session-a", charCount: 10 }),
          toolUsed({ atMs: 1_000, agentSessionId: "session-a" }),
          toolUsed({ atMs: 2_000, agentSessionId: "child-1" }),
          toolUsed({ atMs: 2_500, agentSessionId: "child-1" }),
          toolUsed({ atMs: 3_000, agentSessionId: "child-2" }),
          childTurnCompleted({ atMs: 3_500, agentSessionId: "child-1" }),
          turnCompleted(4_000),
        ],
        {
          ...FULL_HOOK_SET,
          sessionCount: 1,
          subagentTypeBySessionId: new Map([
            ["child-1", "Explore"],
            ["child-2", "Explore"],
          ]),
        },
      ),
    );

    expect(metrics.promptCount).toBe(1);
    expect(metrics.toolUseCount).toBe(1);
    expect(metrics.agentTurnCount).toBe(1);
    expect(metrics.sessionCount).toBe(1);
    expect(metrics.subagentCount).toBe(2);
    expect(metrics.subagentToolCallCount).toBe(3);
    expect(metrics.subagentTypeCounts).toEqual({ Explore: 2 });
  });

  test("an untyped sub-agent counts toward the total but no type", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf([], {
        ...FULL_HOOK_SET,
        subagentTypeBySessionId: new Map([
          ["child-1", "Plan"],
          ["child-2", null],
        ]),
      }),
    );

    expect(metrics.subagentCount).toBe(2);
    expect(metrics.subagentTypeCounts).toEqual({ Plan: 1 });
  });

  test("permission prompts, completed compactions and plan-mode prompts are counted", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf(
        [
          prompt({ atMs: 0, agentSessionId: "session-a", charCount: 10 }),
          planModePrompt(1_000),
          event({
            kind: AssessmentSessionEventKind.AgentPermissionRequested,
            atMs: 2_000,
            agentSessionId: "session-a",
            payload: { toolName: "Bash", toolKind: WorkbenchToolKind.Bash },
          }),
          compaction({ atMs: 3_000, phase: ContextCompactionPhase.Started }),
          compaction({ atMs: 9_000, phase: ContextCompactionPhase.Completed }),
        ],
        FULL_HOOK_SET,
      ),
    );

    expect(metrics.promptCount).toBe(2);
    expect(metrics.planModePromptCount).toBe(1);
    expect(metrics.permissionPromptCount).toBe(1);
    expect(metrics.compactionCount).toBe(1);
  });

  test("the full-hook-set fields are null below disclosure V5", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf([planModePrompt(0)], {
        presentSources: [SessionEventSource.Harness],
        heartbeatSources: [],
        disclosureVersion: AssessmentDisclosureVersion.V4,
      }),
    );

    expect(metrics.subagentCount).toBeNull();
    expect(metrics.subagentToolCallCount).toBeNull();
    expect(metrics.subagentTypeCounts).toBeNull();
    expect(metrics.permissionPromptCount).toBeNull();
    expect(metrics.compactionCount).toBeNull();
    expect(metrics.planModePromptCount).toBeNull();
  });

  test("the full-hook-set fields are null when the harness never reported", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf([], { disclosureVersion: AssessmentDisclosureVersion.V5 }),
    );

    expect(metrics.subagentCount).toBeNull();
    expect(metrics.planModePromptCount).toBeNull();
  });

  test("a V5 harness run with no sub-agents reports zeros, not nulls", () => {
    const metrics = computeWorkbenchMetrics(inputOf([], FULL_HOOK_SET));

    expect(metrics.subagentCount).toBe(0);
    expect(metrics.subagentTypeCounts).toEqual({});
    expect(metrics.compactionCount).toBe(0);
  });

  test("rejected and modified edits are counted from the ledger under V6", () => {
    const metrics = computeWorkbenchMetrics(inputOf([], EDIT_LEDGER));

    expect(metrics.rejectedEditCount).toBe(2);
    expect(metrics.modifiedEditCount).toBe(1);
  });

  test("the edit-ledger fields are null below disclosure V6", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf([], { ...EDIT_LEDGER, disclosureVersion: AssessmentDisclosureVersion.V5 }),
    );

    expect(metrics.rejectedEditCount).toBeNull();
    expect(metrics.modifiedEditCount).toBeNull();
  });

  test("the edit-ledger fields are null when the harness never reported", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf([], { ...EDIT_LEDGER, presentSources: [SessionEventSource.Browser] }),
    );

    expect(metrics.rejectedEditCount).toBeNull();
  });

  test("a V6 harness run with an empty ledger reports zeros, not nulls", () => {
    const metrics = computeWorkbenchMetrics(
      inputOf([], { ...EDIT_LEDGER, codeEditStatusCounts: [] }),
    );

    expect(metrics.rejectedEditCount).toBe(0);
    expect(metrics.modifiedEditCount).toBe(0);
  });
});
