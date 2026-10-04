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

// The statuses whose lines reached the file; a proposal, refusal or failure never did.
const LANDED_STATUSES: ReadonlySet<CodeChangeStatus> = new Set([
  CodeChangeStatus.Applied,
  CodeChangeStatus.Modified,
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
  // Unattributed lines are never folded into the candidate's: two agents'
  // overlapping commands are not a hand edit.
  {
    name: CaptureMetricName.ManualLinesChanged,
    version: 1,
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
    version: 1,
    requires: CaptureCapability.WorkingTree,
    compute: (rows) => {
      const landed = rows.codeChanges.filter(({ status }) =>
        LANDED_STATUSES.has(status),
      );
      const totalLines = sumChangedLines(landed);
      const unattributedLines = sumChangedLines(
        landed.filter(({ origin }) => origin === CodeChangeOrigin.Unattributed),
      );
      return totalLines === 0
        ? null
        : (totalLines - unattributedLines) / totalLines;
    },
  },
];
