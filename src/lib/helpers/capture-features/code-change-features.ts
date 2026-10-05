import { CAPTURE_LANDED_CODE_CHANGE_STATUSES } from "@/lib/constants/capture";
import {
  CaptureCapability,
  CaptureMetricName,
  CodeChangeOrigin,
  CodeChangeStatus,
} from "@/lib/enums/capture";
import type {
  CaptureFeature,
  CaptureRowSet,
  CodeChangeRow,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Lines no writer could be named for, whoever might have made them.
const UNCREDITED_ORIGINS: ReadonlySet<CodeChangeOrigin> = new Set([
  CodeChangeOrigin.Unattributed,
  CodeChangeOrigin.Untracked,
]);

const AGENT_ORIGINS: ReadonlySet<CodeChangeOrigin> = new Set([
  CodeChangeOrigin.AgentTool,
  CodeChangeOrigin.AgentShell,
]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toLandedAgentChanges(rows: CaptureRowSet): CodeChangeRow[] {
  return rows.codeChanges.filter(
    ({ origin, status }) =>
      AGENT_ORIGINS.has(origin) &&
      CAPTURE_LANDED_CODE_CHANGE_STATUSES.has(status),
  );
}

// A change whose retention was never measured has null counts; its lines are
// summed apart as unknown rather than read as kept or lost.
function sumRetainedLines(
  changes: readonly CodeChangeRow[],
  toLines: (change: CodeChangeRow) => number | null,
): number {
  return changes.reduce((total, change) => total + (toLines(change) ?? 0), 0);
}

function sumChangedLines(changes: readonly CodeChangeRow[]): number {
  return changes.reduce(
    (total, { linesAdded, linesRemoved }) => total + linesAdded + linesRemoved,
    0,
  );
}

// /////////////////////////////////////////////
/* Features */
// /////////////////////////////////////////////

// Review counts are over the agent's own edit tools, sub-agents' included: a
// shell or hand change was never put to the candidate to accept.
/** The rule metrics read off a scope's code changes. */
export const CODE_CHANGE_FEATURES: readonly CaptureFeature[] = [
  {
    name: CaptureMetricName.RejectedEditCount,
    version: 1,
    requires: CaptureCapability.Edits,
    compute: (rows) =>
      rows.codeChanges.filter(
        ({ origin, status }) =>
          origin === CodeChangeOrigin.AgentTool &&
          status === CodeChangeStatus.Rejected,
      ).length,
  },
  {
    name: CaptureMetricName.ModifiedEditCount,
    version: 1,
    requires: CaptureCapability.Edits,
    compute: (rows) =>
      rows.codeChanges.filter(
        ({ origin, status }) =>
          origin === CodeChangeOrigin.AgentTool &&
          status === CodeChangeStatus.Modified,
      ).length,
  },
  // Unattributed and untracked lines are never folded into the candidate's: two
  // agents' overlapping commands, or a turn whose hooks were lost, is not a hand edit.
  {
    name: CaptureMetricName.ManualLinesChanged,
    version: 2,
    requires: CaptureCapability.WorkingTree,
    compute: (rows) =>
      sumChangedLines(
        rows.codeChanges.filter(
          ({ origin }) => origin === CodeChangeOrigin.Human,
        ),
      ),
  },
  {
    name: CaptureMetricName.AttributedLineCoverage,
    version: 2,
    requires: CaptureCapability.WorkingTree,
    compute: (rows) => {
      const landed = rows.codeChanges.filter(({ status }) =>
        CAPTURE_LANDED_CODE_CHANGE_STATUSES.has(status),
      );
      const totalLines = sumChangedLines(landed);
      const unattributedLines = sumChangedLines(
        landed.filter(({ origin }) => UNCREDITED_ORIGINS.has(origin)),
      );
      return totalLines === 0
        ? null
        : (totalLines - unattributedLines) / totalLines;
    },
  },
  {
    name: CaptureMetricName.AgentLinesKept,
    version: 1,
    requires: CaptureCapability.Edits,
    compute: (rows) =>
      sumRetainedLines(
        toLandedAgentChanges(rows),
        ({ keptLines }) => keptLines,
      ),
  },
  {
    name: CaptureMetricName.AgentLinesRewritten,
    version: 1,
    requires: CaptureCapability.Edits,
    compute: (rows) =>
      sumRetainedLines(
        toLandedAgentChanges(rows),
        ({ rewrittenLines }) => rewrittenLines,
      ),
  },
  {
    name: CaptureMetricName.AgentLinesReverted,
    version: 1,
    requires: CaptureCapability.Edits,
    compute: (rows) =>
      sumRetainedLines(
        toLandedAgentChanges(rows),
        ({ revertedLines }) => revertedLines,
      ),
  },
  {
    name: CaptureMetricName.AgentLinesUnknown,
    version: 1,
    requires: CaptureCapability.Edits,
    compute: (rows) =>
      sumRetainedLines(
        toLandedAgentChanges(rows),
        ({ keptLines, linesAdded }) => (keptLines === null ? linesAdded : 0),
      ),
  },
];
