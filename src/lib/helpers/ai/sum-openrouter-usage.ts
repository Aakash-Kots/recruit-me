import type { OpenRouterUsage } from "@/lib/types/ai";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The sum of the reported values, or null when no usage reported the field. */
function sumReported(values: readonly (number | null)[]): number | null {
  const reported = values.filter((value) => value !== null);
  return reported.length === 0
    ? null
    : reported.reduce((total, value) => total + value, 0);
}

// A field only some calls reported sums what was reported: a partial cost still
// bills the run, where null would read as nothing known at all.
/** The combined usage of several calls, or null when there were none. */
export function sumOpenRouterUsage(
  usages: readonly OpenRouterUsage[],
): OpenRouterUsage | null {
  if (usages.length === 0) return null;
  return {
    promptTokens: usages.reduce((total, usage) => total + usage.promptTokens, 0),
    completionTokens: usages.reduce(
      (total, usage) => total + usage.completionTokens,
      0,
    ),
    cachedPromptTokens: sumReported(usages.map((usage) => usage.cachedPromptTokens)),
    cacheWriteTokens: sumReported(usages.map((usage) => usage.cacheWriteTokens)),
    costNanoUsd: sumReported(usages.map((usage) => usage.costNanoUsd)),
  };
}
