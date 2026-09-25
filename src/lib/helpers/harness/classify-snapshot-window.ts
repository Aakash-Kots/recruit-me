import { CodeEditOrigin, SnapshotBoundary } from "@/lib/enums/harness";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClassifySnapshotWindowInput = {
  boundary: SnapshotBoundary;
  prevBoundary: SnapshotBoundary;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Only a stop-to-prompt window is certainly outside a turn. Anything else spans
// one, including a turn whose Stop never fired because it was interrupted.
/** Whether a snapshot window's unexplained changes were the candidate's or the agent's shell. */
export function classifySnapshotWindow({
  boundary,
  prevBoundary,
}: ClassifySnapshotWindowInput): CodeEditOrigin {
  const startedOutsideTurn =
    prevBoundary === SnapshotBoundary.Stop || prevBoundary === SnapshotBoundary.None;
  return startedOutsideTurn && boundary === SnapshotBoundary.Prompt
    ? CodeEditOrigin.Human
    : CodeEditOrigin.AgentShell;
}
