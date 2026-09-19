import {
  WORKBENCH_ACTIVE_HEARTBEAT_GAP_MS,
  WORKBENCH_REVIEW_MIN_DWELL_MS,
} from "@/lib/constants/workbench";
import {
  AssessmentSessionEventKind,
  DiffRefreshReason,
  SessionEventSource,
} from "@/lib/enums/workbench";
import type {
  ComputeWorkbenchMetricsInput,
  ScoredPromptInput,
  WorkbenchMetrics,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The median of a list, averaging the middle pair when the count is even. */
function toMedian(values: readonly number[]): number | null {
  if (values.length === 0) return null;

  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 1) return sorted[middle] ?? null;

  const lower = sorted[middle - 1];
  const upper = sorted[middle];
  if (lower === undefined || upper === undefined) return null;
  return (lower + upper) / 2;
}

/** The mean of a list, or null when there is nothing to average. */
function toMean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

// Only prompts within one agent session are consecutive; a gap across sessions is
// the candidate starting fresh, not thinking, so gaps are pooled per session.
/** The gaps between successive prompts, pooled across every session. */
function toPromptGaps(promptTimesBySession: Map<string, number[]>): number[] {
  const gaps: number[] = [];
  for (const times of promptTimesBySession.values()) {
    const sorted = [...times].sort((left, right) => left - right);
    for (let index = 1; index < sorted.length; index += 1) {
      const previous = sorted[index - 1];
      const current = sorted[index];
      if (previous === undefined || current === undefined) continue;
      gaps.push(current - previous);
    }
  }
  return gaps;
}

// A heartbeat only fires while the tab is visible, so a gap past the cap is time
// the candidate was away; it is capped rather than summed so it never inflates.
/** The present time a heartbeat stream evidences, each gap capped at the away threshold. */
function toPresentMs(heartbeatTimes: readonly number[]): number {
  const sorted = [...heartbeatTimes].sort((left, right) => left - right);
  let presentMs = 0;
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1];
    const current = sorted[index];
    if (previous === undefined || current === undefined) continue;
    presentMs += Math.min(current - previous, WORKBENCH_ACTIVE_HEARTBEAT_GAP_MS);
  }
  return presentMs;
}

/** The mean quality of the scored prompts, or null when none are scored. */
function toPromptQualityMean(prompts: readonly ScoredPromptInput[]): number | null {
  const scores = prompts
    .map((prompt) => prompt.qualityScore)
    .filter((score): score is number => score !== null);
  return toMean(scores);
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A full recompute over the assessment's stored activity, pure and I/O-free so it
// can be unit-tested in isolation. Counts are 0 on no data; medians, rates, and
// extrema are null, because "did none" and "we have no data" are different answers.
/** Compute an assessment's behavioral workbench rollup from its stored activity. */
export function computeWorkbenchMetrics({
  events,
  prompts,
  countedCommitShas,
  sessionCount,
  worktreeCount,
  presentSources,
  heartbeatSources,
}: ComputeWorkbenchMetricsInput): WorkbenchMetrics {
  const promptCharCounts: number[] = [];
  const promptTimesBySession = new Map<string, number[]>();
  const heartbeatTimes: number[] = [];
  const pushedShas = new Set<string>();

  let promptCount = 0;
  let idleMs = 0;
  let agentTurnCount = 0;
  let interruptCount = 0;
  let failedTurnCount = 0;
  let toolUseCount = 0;
  let manualSaveCount = 0;
  let manualLinesChanged = 0;
  let terminalCommandCount = 0;
  let diffReviewMs = 0;
  let diffReviewCount = 0;
  let reviewAfterTurnCount = 0;
  let firstActivityMs: number | null = null;
  let lastActivityMs: number | null = null;
  let computedThroughMs: number | null = null;

  for (const event of events) {
    const occurredMs = event.occurredAt.getTime();
    const receivedMs = event.receivedAt.getTime();
    firstActivityMs =
      firstActivityMs === null ? occurredMs : Math.min(firstActivityMs, occurredMs);
    lastActivityMs =
      lastActivityMs === null ? occurredMs : Math.max(lastActivityMs, occurredMs);
    computedThroughMs =
      computedThroughMs === null ? receivedMs : Math.max(computedThroughMs, receivedMs);

    switch (event.kind) {
      case AssessmentSessionEventKind.PromptSubmitted: {
        promptCount += 1;
        promptCharCounts.push(event.payload.charCount);
        const times = promptTimesBySession.get(event.agentSessionId) ?? [];
        promptTimesBySession.set(event.agentSessionId, [...times, occurredMs]);
        break;
      }
      case AssessmentSessionEventKind.WorkbenchHeartbeat:
        heartbeatTimes.push(occurredMs);
        break;
      case AssessmentSessionEventKind.IdleEnded:
        idleMs += event.payload.idleMs;
        break;
      case AssessmentSessionEventKind.AgentTurnCompleted:
        agentTurnCount += 1;
        break;
      case AssessmentSessionEventKind.AgentTurnInterrupted:
        interruptCount += 1;
        break;
      case AssessmentSessionEventKind.AgentTurnFailed:
        failedTurnCount += 1;
        break;
      case AssessmentSessionEventKind.AgentToolUsed:
        toolUseCount += 1;
        break;
      case AssessmentSessionEventKind.TerminalCommandExecuted:
        terminalCommandCount += 1;
        break;
      case AssessmentSessionEventKind.FileSaved:
        manualSaveCount += 1;
        manualLinesChanged += event.payload.linesAdded + event.payload.linesRemoved;
        break;
      case AssessmentSessionEventKind.DiffPanelDwell:
        diffReviewMs += event.payload.ms;
        diffReviewCount += 1;
        if (
          event.payload.startedAfter === DiffRefreshReason.TurnCompleted &&
          event.payload.ms >= WORKBENCH_REVIEW_MIN_DWELL_MS
        ) {
          reviewAfterTurnCount += 1;
        }
        break;
      case AssessmentSessionEventKind.BranchPushed:
        for (const sha of event.payload.pushedShas) pushedShas.add(sha);
        break;
    }
  }

  const presentMs = toPresentMs(heartbeatTimes);
  const distinctCountedShas = new Set(countedCommitShas);
  const workbenchPushedCount = [...distinctCountedShas].filter((sha) =>
    pushedShas.has(sha),
  ).length;
  const medianPromptChars = toMedian(promptCharCounts);

  // Provenance gates: a field a source never reported is "not observed" (null),
  // never a self-reported zero the recruiter would read as a real measurement.
  // Presence and diff review need a heartbeat-bearing source (the browser, or the
  // editor extension on an own-harness run), not the browser specifically.
  const hasPresenceSignal = heartbeatSources.length > 0;
  const hasDaemon = presentSources.includes(SessionEventSource.Daemon);

  return {
    promptCount,
    medianPromptGapMs: toMedian(toPromptGaps(promptTimesBySession)),
    medianPromptChars: medianPromptChars === null ? null : Math.round(medianPromptChars),
    activeMs: hasPresenceSignal ? Math.max(0, presentMs - idleMs) : null,
    idleMs: hasPresenceSignal ? idleMs : null,
    agentTurnCount,
    interruptCount,
    failedTurnCount,
    toolUseCount,
    manualSaveCount,
    manualLinesChanged,
    terminalCommandCount,
    diffReviewMs: hasPresenceSignal ? diffReviewMs : null,
    diffReviewCount: hasPresenceSignal ? diffReviewCount : null,
    reviewAfterTurnRate:
      !hasPresenceSignal || agentTurnCount === 0
        ? null
        : Math.min(1, reviewAfterTurnCount / agentTurnCount),
    worktreeCount,
    sessionCount,
    workbenchCommitShare:
      !hasDaemon || distinctCountedShas.size === 0
        ? null
        : workbenchPushedCount / distinctCountedShas.size,
    promptQualityMean: toPromptQualityMean(prompts),
    firstActivityAt: firstActivityMs === null ? null : new Date(firstActivityMs),
    lastActivityAt: lastActivityMs === null ? null : new Date(lastActivityMs),
    computedThroughReceivedAt:
      computedThroughMs === null ? null : new Date(computedThroughMs),
  };
}
