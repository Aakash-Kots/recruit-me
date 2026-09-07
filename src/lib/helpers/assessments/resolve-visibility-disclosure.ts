import {
  ASSESSMENT_VISIBILITY_DISCLOSURES,
  ASSESSMENT_VISIBILITY_DISCLOSURE_VERSION,
} from "@/lib/constants/assessments";
import type { AssessmentVisibilityDisclosure } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A candidate who has accepted sees the version they accepted under; one who has
// not yet accepted sees the current version. An unknown version falls back to the
// current one rather than showing nothing.
/** The visibility disclosure for a version, or the current one when unknown. */
export function resolveVisibilityDisclosure(
  version: number | null,
): AssessmentVisibilityDisclosure {
  const target = version ?? ASSESSMENT_VISIBILITY_DISCLOSURE_VERSION;
  const match = ASSESSMENT_VISIBILITY_DISCLOSURES.find(
    (disclosure) => disclosure.version === target,
  );
  if (match) return match;

  const current = ASSESSMENT_VISIBILITY_DISCLOSURES.find(
    (disclosure) => disclosure.version === ASSESSMENT_VISIBILITY_DISCLOSURE_VERSION,
  );
  // The current version is always present in the array, so this is unreachable in
  // practice; the throw keeps the return type non-nullable.
  if (!current) {
    throw new Error("No current visibility disclosure is defined");
  }
  return current;
}
