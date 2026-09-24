import {
  PROMPT_QUALITY_DIMENSION_LABELS,
  WORKBENCH_PROMPT_SCORE_MAX,
} from "@/lib/constants/workbench";
import type {
  PromptQualityDimensionKey,
  PromptQualityDimensionMeans,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Compared at the one decimal the bars print, so the sentence never names a
// strongest and weakest the reader sees as equal.
/** One sentence naming the strongest and weakest prompt-quality dimensions. */
export function describePromptDimensions({
  means,
  weakest,
}: PromptQualityDimensionMeans): string {
  const keys = Object.keys(
    PROMPT_QUALITY_DIMENSION_LABELS,
  ) as PromptQualityDimensionKey[];
  const strongest = keys.reduce((highest, key) =>
    means[key] > means[highest] ? key : highest,
  );
  const strongestShown = means[strongest].toFixed(1);

  if (strongestShown === means[weakest].toFixed(1)) {
    return `Even across all four dimensions, at ${strongestShown} of ${WORKBENCH_PROMPT_SCORE_MAX}.`;
  }
  const label = (key: PromptQualityDimensionKey) =>
    PROMPT_QUALITY_DIMENSION_LABELS[key].toLowerCase();
  return `Strongest on ${label(strongest)}, weakest on ${label(weakest)}.`;
}
