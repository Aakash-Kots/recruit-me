import { AgenticCaptureProjectStatus } from "@/lib/enums/agentic-profile";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Unknown values read as pending, so a drifted enum surfaces for review rather
// than being silently treated as kept.
/** Read a stored project status back as the enum, defaulting to pending. */
export function toAgenticCaptureProjectStatus(
  value: string,
): AgenticCaptureProjectStatus {
  return (
    Object.values(AgenticCaptureProjectStatus).find(
      (entry) => entry === value,
    ) ?? AgenticCaptureProjectStatus.Pending
  );
}
