import type { IsDeadlinePassedInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The one "passed" comparison: whether `now` has reached or gone past `deadline`. */
export function isDeadlinePassed({
  deadline,
  now,
}: IsDeadlinePassedInput): boolean {
  return now.getTime() >= deadline.getTime();
}
