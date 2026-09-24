import type {
  PromptExtremes,
  WorkbenchPromptView,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Ties go to the earlier prompt. Nothing is picked when every scored prompt
// shares one score, since a best and worst would then be the same claim twice.
/** The highest- and lowest-scored prompts, or null when fewer than two scores differ. */
export function pickPromptExtremes(
  prompts: readonly WorkbenchPromptView[],
): PromptExtremes | null {
  const scored = prompts.filter((prompt) => prompt.qualityScore !== null);
  const [first] = scored;
  if (first === undefined) return null;

  const scoreOf = (prompt: WorkbenchPromptView) => prompt.qualityScore ?? 0;
  const strongest = scored.reduce(
    (best, prompt) => (scoreOf(prompt) > scoreOf(best) ? prompt : best),
    first,
  );
  const weakest = scored.reduce(
    (worst, prompt) => (scoreOf(prompt) < scoreOf(worst) ? prompt : worst),
    first,
  );

  return scoreOf(strongest) === scoreOf(weakest)
    ? null
    : { strongest, weakest };
}
