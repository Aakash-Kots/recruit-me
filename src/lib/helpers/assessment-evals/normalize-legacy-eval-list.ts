import { AssessmentEval } from "@/lib/enums/assessment-evals";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Null drops an eval that was retired with nothing to take its place.
const LEGACY_EVAL_REPLACEMENTS = new Map<string, AssessmentEval | null>([
  ["code_quality", AssessmentEval.Code],
  ["runnability", null],
  ["observed_workflow", null],
  ["ai_collaboration", AssessmentEval.Steering],
  ["engineering_process", null],
]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Copilot proposals stored before the catalog changed still name retired evals;
// anything else passes through untouched for the schema to judge.
/** Rewrite retired eval names in an eval list to the current catalog. */
export function normalizeLegacyEvalList(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.flatMap((entry) => {
    if (typeof entry !== "string") return [entry];
    const replacement = LEGACY_EVAL_REPLACEMENTS.get(entry);
    if (replacement === undefined) return [entry];
    return replacement === null ? [] : [replacement];
  });
}
