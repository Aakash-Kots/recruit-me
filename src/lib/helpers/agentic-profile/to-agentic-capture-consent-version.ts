import { AgenticCaptureConsentVersion } from "@/lib/enums/agentic-profile";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A pgEnum column reads back as a plain string, which TypeScript will not
// assign to a string enum however identical the values are.
/** Read a stored consent version back as the enum, defaulting to v1. */
export function toAgenticCaptureConsentVersion(
  value: string,
): AgenticCaptureConsentVersion {
  return (
    Object.values(AgenticCaptureConsentVersion).find((entry) => entry === value) ??
    AgenticCaptureConsentVersion.V1
  );
}
