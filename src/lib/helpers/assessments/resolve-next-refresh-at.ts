import { addMilliseconds } from "date-fns";
import {
  ASSESSMENT_BOUNDARY_POLL_MS,
  ASSESSMENT_DEADLINE_GRACE_MS,
} from "@/lib/constants/assessments";
import { AssessmentFormat, AssessmentStatus } from "@/lib/enums/assessments";
import type { ResolveNextRefreshAtInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The instant a deadline job acts on this row: expiry for an unstarted row,
// collection for a running one. Take-homes have no job that moves them.
function resolveJobBoundary({
  assessment,
}: ResolveNextRefreshAtInput): Date | null {
  const { status, format, dueAt, startBy } = assessment;
  if (format !== AssessmentFormat.Timed) return null;

  switch (status) {
    case AssessmentStatus.Accepted:
    case AssessmentStatus.Ready:
      return startBy === null
        ? null
        : addMilliseconds(startBy, ASSESSMENT_DEADLINE_GRACE_MS);
    case AssessmentStatus.InProgress:
      return dueAt === null
        ? null
        : addMilliseconds(dueAt, ASSESSMENT_DEADLINE_GRACE_MS);
    default:
      return null;
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Past the boundary the job may still be finishing, so the answer becomes a short
// poll; each refresh re-asks with the server's new `now`, and it ends when the status moves.
/** The next instant the server's answer about this assessment is due to change, or null if none is. */
export function resolveNextRefreshAt(
  input: ResolveNextRefreshAtInput,
): Date | null {
  const boundary = resolveJobBoundary(input);
  if (boundary === null) return null;
  return input.now < boundary
    ? boundary
    : addMilliseconds(input.now, ASSESSMENT_BOUNDARY_POLL_MS);
}
