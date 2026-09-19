import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// V2 (workbench) and V3 (own-harness) both disclose agent prompts, replies and
// tool calls, so both carry the workbench dashboard surfaces. V1 does not.
/** Whether a disclosure version discloses agent behavioral signal. */
export function hasBehavioralDisclosure(
  version: AssessmentDisclosureVersion,
): boolean {
  return version >= AssessmentDisclosureVersion.V2;
}
