import { CAPTURE_LANDED_CODE_CHANGE_STATUSES } from "@/lib/constants/capture";
import {
  CaptureCapability,
  CaptureMetricName,
  CodeChangeOrigin,
  CodeChangeStatus,
} from "@/lib/enums/capture";
import type { CaptureFeature, CodeChangeRow } from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Lines no writer could be named for, whoever might have made them.
const UNCREDITED_ORIGINS: ReadonlySet<CodeChangeOrigin> = new Set([
  CodeChangeOrigin.Unattributed,
  CodeChangeOrigin.Untracked,
]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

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
];
