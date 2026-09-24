import type {
  PromptQualityDimensionKey,
  PromptQualityDimensionMeans,
  PromptQualityDimensions,
  WorkbenchPromptView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The judge's holistic score is not an average of these, so the means say where
// the prompts were weakest rather than recomputing the headline number.
/** Each prompt-quality dimension's mean over the scored prompts, or null when none are scored. */
export function computePromptDimensionMeans(
  prompts: readonly WorkbenchPromptView[],
): PromptQualityDimensionMeans | null {
  const scored = prompts.flatMap((prompt) =>
    prompt.qualityDimensions === null ? [] : [prompt.qualityDimensions],
  );
  if (scored.length === 0) return null;

  const meanOf = (key: PromptQualityDimensionKey) =>
    scored.reduce((sum, dimensions) => sum + dimensions[key], 0) / scored.length;
  const means: PromptQualityDimensions = {
    specificity: meanOf("specificity"),
    context: meanOf("context"),
    decomposition: meanOf("decomposition"),
    verification: meanOf("verification"),
  };
  const keys = Object.keys(means) as PromptQualityDimensionKey[];
  const weakest = keys.reduce((lowest, key) => (means[key] < means[lowest] ? key : lowest));

  return { means, weakest, scoredCount: scored.length };
}
