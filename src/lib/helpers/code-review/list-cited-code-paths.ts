import type { CodeCriterionAnswer, CodeEvalAgentOutput } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Every distinct path an agent answer cites, across dimensions, strengths, issues and criteria. */
export function listCitedCodePaths(
  output: CodeEvalAgentOutput,
  criteria: readonly CodeCriterionAnswer[],
): string[] {
  const citations = [
    ...output.dimensions,
    ...output.strengths,
    ...output.issues,
    ...criteria,
  ].flatMap((item) => item.citations);
  return [...new Set(citations.map((citation) => citation.path))].toSorted();
}
