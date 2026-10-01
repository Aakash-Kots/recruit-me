import type { CodeEvalAgentOutput } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Every distinct path an agent answer cites, across dimensions, strengths and concerns. */
export function listCitedCodePaths(output: CodeEvalAgentOutput): string[] {
  const citations = [
    ...output.dimensions,
    ...output.strengths,
    ...output.concerns,
  ].flatMap((item) => item.citations);
  return [...new Set(citations.map((citation) => citation.path))].toSorted();
}
