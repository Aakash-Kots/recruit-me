import type { SuccessCriterionSnapshot } from "@/lib/schemas";
import type { CandidateSuccessCriterion } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Built field by field rather than by omitting keys, so priority, or a field
// added later, stays server-side until someone chooses to show it.
/** The pinned criteria as a candidate may read them: ids and text, no priorities. */
export function toCandidateSuccessCriteria(
  successCriteria: SuccessCriterionSnapshot | null,
): CandidateSuccessCriterion[] {
  return (successCriteria ?? []).map((criterion) => ({
    id: criterion.id,
    text: criterion.text,
  }));
}
