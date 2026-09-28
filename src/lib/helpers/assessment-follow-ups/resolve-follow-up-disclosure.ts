import {
  ASSESSMENT_FOLLOW_UP_DISCLOSURES,
  ASSESSMENT_FOLLOW_UP_DISCLOSURE_VERSION,
} from "@/lib/constants/assessment-follow-ups";
import type { AssessmentVisibilityDisclosure } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Before accept nothing is stamped, so the candidate previews the current version;
// an unknown version also falls back to it rather than showing nothing.
/** The follow-up disclosure for a stamped version, or the current one. */
export function resolveFollowUpDisclosure(
  version: number | null,
): AssessmentVisibilityDisclosure {
  const target = version ?? ASSESSMENT_FOLLOW_UP_DISCLOSURE_VERSION;
  const match =
    ASSESSMENT_FOLLOW_UP_DISCLOSURES.find(
      (disclosure) => disclosure.version === target,
    ) ??
    ASSESSMENT_FOLLOW_UP_DISCLOSURES.find(
      (disclosure) =>
        disclosure.version === ASSESSMENT_FOLLOW_UP_DISCLOSURE_VERSION,
    );
  // The current version is always in the array; the throw keeps the return type
  // non-nullable.
  if (!match) throw new Error("No current follow-up disclosure is defined");
  return match;
}
