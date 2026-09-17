import { ASSESSMENT_DEADLINE_ENFORCED_FROM } from "@/lib/constants/assessments";
import type { IsDeadlineEnforcedInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The only reader of `ASSESSMENT_DEADLINE_ENFORCED_FROM`, so no other caller can
// forget it: a `dueAt` from before this instant is display-only, never enforced.
/** Whether this `dueAt` is recent enough to actually be enforced. */
export function isDeadlineEnforced({
  dueAt,
}: IsDeadlineEnforcedInput): boolean {
  return dueAt.getTime() >= ASSESSMENT_DEADLINE_ENFORCED_FROM.getTime();
}
