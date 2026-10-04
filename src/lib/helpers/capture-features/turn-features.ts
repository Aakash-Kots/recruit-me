import {
  AgentTurnOutcome,
  CaptureCapability,
  CaptureMetricName,
} from "@/lib/enums/capture";
import { ClaudePermissionMode } from "@/lib/enums/harness";
import { computeMedian } from "@/lib/helpers/common/compute-median";
import type {
  AgentTurnRow,
  CaptureFeature,
  CaptureRowSet,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A blocked prompt never reached the agent, so it is no prompt the candidate sent.
function toPromptTurns(rows: CaptureRowSet): AgentTurnRow[] {
  return rows.turns.filter(
    ({ outcome }) => outcome !== AgentTurnOutcome.Blocked,
  );
}

// A gap across sessions is the candidate starting fresh, not thinking, so gaps
// are taken within each session and pooled.
function toPromptGaps(turns: readonly AgentTurnRow[]): number[] {
  return [...Map.groupBy(turns, ({ sessionId }) => sessionId).values()].flatMap(
    (sessionTurns) => {
      const starts = sessionTurns
        .map(({ startedAt }) => startedAt.getTime())
        .toSorted((left, right) => left - right);
      return starts
        .slice(1)
        .map((start, index) => start - (starts[index] ?? start));
    },
  );
}

// /////////////////////////////////////////////
/* Features */
// /////////////////////////////////////////////

/** The rule metrics read off a scope's agent turns. */
export const TURN_FEATURES: readonly CaptureFeature[] = [
  {
    name: CaptureMetricName.PromptCount,
    version: 1,
    requires: CaptureCapability.Prompts,
    compute: (rows) => toPromptTurns(rows).length,
  },
  {
    name: CaptureMetricName.MedianPromptGapMs,
    version: 1,
    requires: CaptureCapability.Prompts,
    compute: (rows) => computeMedian(toPromptGaps(toPromptTurns(rows))),
  },
  {
    name: CaptureMetricName.MedianPromptChars,
    version: 1,
    requires: CaptureCapability.Prompts,
    compute: (rows) => {
      const median = computeMedian(
        toPromptTurns(rows).map(({ promptChars }) => promptChars),
      );
      return median === null ? null : Math.round(median);
    },
  },
  {
    name: CaptureMetricName.InterruptCount,
    version: 1,
    requires: CaptureCapability.Prompts,
    compute: (rows) =>
      rows.turns.filter(
        ({ outcome }) => outcome === AgentTurnOutcome.Interrupted,
      ).length,
  },
  {
    name: CaptureMetricName.FailedTurnCount,
    version: 1,
    requires: CaptureCapability.Prompts,
    compute: (rows) =>
      rows.turns.filter(({ outcome }) => outcome === AgentTurnOutcome.Failed)
        .length,
  },
  // Permission mode is kept only with the full hook set, which is what grants
  // `permissions`; without it, every prompt would read as not in plan mode.
  {
    name: CaptureMetricName.PlanModePromptCount,
    version: 1,
    requires: CaptureCapability.Permissions,
    compute: (rows) =>
      toPromptTurns(rows).filter(
        ({ permissionMode }) => permissionMode === ClaudePermissionMode.Plan,
      ).length,
  },
];
