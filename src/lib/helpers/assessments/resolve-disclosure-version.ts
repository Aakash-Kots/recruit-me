import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A numeric enum's `Object.values` carries its reverse mapping too, so the
// string keys are filtered out rather than compared against a version number.
const KNOWN_DISCLOSURE_VERSIONS: readonly AssessmentDisclosureVersion[] =
  Object.values(AssessmentDisclosureVersion).filter(
    (entry): entry is AssessmentDisclosureVersion => typeof entry === "number",
  );

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An assessment accepted before the column existed carries null, and an unknown
// version falls back rather than leaving a dashboard with nothing to render.
/** Read a stored disclosure version back as the enum, defaulting to v1. */
export function resolveDisclosureVersion(
  version: number | null,
): AssessmentDisclosureVersion {
  return (
    KNOWN_DISCLOSURE_VERSIONS.find((entry) => entry === version) ??
    AssessmentDisclosureVersion.V1
  );
}
