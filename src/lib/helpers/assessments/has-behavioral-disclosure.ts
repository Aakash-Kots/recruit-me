import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// V2 and V3 both disclose agent prompts, replies and tool calls, so both carry
// the Working with AI surfaces. V1 does not.
/** Whether a disclosure version discloses agent behavioral signal. */
export function hasBehavioralDisclosure(
  version: AssessmentDisclosureVersion,
): boolean {
  return version >= AssessmentDisclosureVersion.V2;
}
