import { CaptureMetricName } from "@/lib/enums/capture";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { CaptureMetricValues } from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Names who wrote the changes before how they were steered, since that is the
// first thing a recruiter reads the habits for. Unseen hand edits claim neither way.
/** One sentence characterising how the candidate split the work with the agent. */
export function describeWorkingStyle(metrics: CaptureMetricValues): string {
  const promptCount = metrics[CaptureMetricName.PromptCount];
  const manualLinesChanged = metrics[CaptureMetricName.ManualLinesChanged];
  const medianPromptGapMs = metrics[CaptureMetricName.MedianPromptGapMs];
  if (promptCount === undefined && manualLinesChanged === undefined) {
    return "Couldn't see how they worked with the agent.";
  }

  const prompts = promptCount ?? 0;
  const handEditedLines = manualLinesChanged ?? 0;
  if (prompts === 0 && handEditedLines === 0) {
    return "No agent activity captured.";
  }

  const split =
    prompts === 0
      ? "Worked by hand"
      : manualLinesChanged === undefined
        ? "Worked with the agent"
        : handEditedLines === 0
          ? "Worked through the agent"
          : "Mixed hand edits with agent work";
  if (prompts === 0) return `${split}.`;

  const cadence =
    medianPromptGapMs === null || medianPromptGapMs === undefined
      ? ""
      : ` about ${formatDurationMs(medianPromptGapMs)} apart`;
  return `${split}, steering with ${pluralize(prompts, "prompt")}${cadence}.`;
}
