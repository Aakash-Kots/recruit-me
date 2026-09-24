import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { WorkbenchMetricsView } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Names who wrote the changes before how they were steered, since that is the
// first thing a recruiter reads the habits for. Zero hand edits may be uncaptured.
/** One sentence characterising how the candidate split the work with the agent. */
export function describeWorkingStyle({
  promptCount,
  medianPromptGapMs,
  agentTurnCount,
  manualLinesChanged,
}: WorkbenchMetricsView): string {
  if (agentTurnCount === 0 && manualLinesChanged === 0) {
    return promptCount === 0
      ? "No agent activity captured yet."
      : `Sent ${pluralize(promptCount, "prompt")}; the agent has not taken a turn yet.`;
  }

  const split =
    agentTurnCount === 0
      ? "Worked by hand"
      : manualLinesChanged === 0
        ? "Worked through the agent"
        : "Mixed hand edits with agent work";
  if (promptCount === 0) return `${split}.`;

  const cadence =
    medianPromptGapMs === null
      ? ""
      : ` about ${formatDurationMs(medianPromptGapMs)} apart`;
  return `${split}, steering with ${pluralize(promptCount, "prompt")}${cadence}.`;
}
