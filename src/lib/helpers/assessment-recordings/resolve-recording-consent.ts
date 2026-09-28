import {
  ASSESSMENT_RECORDING_CONSENTS,
  ASSESSMENT_RECORDING_CONSENT_VERSION,
} from "@/lib/constants/assessment-recordings";
import type { AssessmentRecordingConsent } from "@/lib/types/assessment-recordings";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A candidate who has accepted sees the version they agreed to; one who has not
// yet accepted, or whose version is unknown, sees the current one.
/** The recording consent for a version, or the current one when unset or unknown. */
export function resolveRecordingConsent(
  version: number | null,
): AssessmentRecordingConsent {
  const match =
    ASSESSMENT_RECORDING_CONSENTS.find((consent) => consent.version === version) ??
    ASSESSMENT_RECORDING_CONSENTS.find(
      (consent) => consent.version === ASSESSMENT_RECORDING_CONSENT_VERSION,
    );
  // The current version is always present in the array, so this is unreachable in
  // practice; the throw keeps the return type non-nullable.
  if (!match) throw new Error("No current recording consent is defined");
  return match;
}
