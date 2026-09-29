import { AgenticCaptureProjectStatus } from "@/lib/enums/agentic-profile";
import type { AgenticProjectSummary } from "@/lib/types/agentic-profile";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ComparableAgenticProject = Pick<
  AgenticProjectSummary,
  "status" | "lastActivityAt" | "displayName"
>;

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Shared by the list service and the page, so an optimistic Keep or Exclude
// re-sorts the row to where the refreshed list will put it.
/** Order projects pending first, then by latest activity, with quiet projects last and ties by name. */
export function compareAgenticProjects(
  left: ComparableAgenticProject,
  right: ComparableAgenticProject,
): number {
  const leftIsPending = left.status === AgenticCaptureProjectStatus.Pending;
  const rightIsPending = right.status === AgenticCaptureProjectStatus.Pending;
  if (leftIsPending !== rightIsPending) return leftIsPending ? -1 : 1;

  const leftActivity = left.lastActivityAt?.getTime() ?? -Infinity;
  const rightActivity = right.lastActivityAt?.getTime() ?? -Infinity;
  if (leftActivity !== rightActivity) return rightActivity - leftActivity;

  return left.displayName.localeCompare(right.displayName);
}
