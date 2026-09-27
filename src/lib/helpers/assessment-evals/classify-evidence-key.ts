import { EvidenceKeyRejection } from "@/lib/enums/assessment-evals";
import { parseEvalEvidenceKey } from "@/lib/helpers/assessment-evals/to-eval-evidence-key";
import type { ClassifyEvidenceKeyInput } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Why one cited evidence key fails, checked malformed, then unshown, then unresolved; null when it holds. */
export function classifyEvidenceKey({
  key,
  shownKeys,
  unresolvedKeys,
}: ClassifyEvidenceKeyInput): EvidenceKeyRejection | null {
  if (parseEvalEvidenceKey(key) === null) return EvidenceKeyRejection.Malformed;
  if (!shownKeys.has(key)) return EvidenceKeyRejection.NotShown;
  if (unresolvedKeys.has(key)) return EvidenceKeyRejection.Unresolved;
  return null;
}
