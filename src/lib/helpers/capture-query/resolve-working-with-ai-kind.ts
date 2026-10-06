import { ASSESSMENT_LIVE_STATUSES } from "@/lib/constants/assessments";
import { DashboardAudience } from "@/lib/enums/assessments";
import { WorkingWithAiKind } from "@/lib/enums/capture-query";
import { isReleasedToCandidate } from "@/lib/helpers/workbench/is-released-to-candidate";
import type { ResolveWorkingWithAiKindInput } from "@/lib/types/capture-query";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The audience break is deliberate: the business watches signals land, but a
// candidate sees nothing until the work is out of their hands, so no count can
// be gamed against a target they can watch.
/** Resolve how an attempt's "how they worked" section renders for one audience. */
export function resolveWorkingWithAiKind({
  audience,
  status,
  hasCapture,
  hasReadyRecord,
}: ResolveWorkingWithAiKindInput): WorkingWithAiKind {
  if (!hasCapture) return WorkingWithAiKind.NoCapture;
  if (
    audience === DashboardAudience.Candidate &&
    !isReleasedToCandidate(status)
  ) {
    return WorkingWithAiKind.PendingSubmission;
  }
  if (ASSESSMENT_LIVE_STATUSES.includes(status)) {
    return WorkingWithAiKind.InProgress;
  }
  return hasReadyRecord
    ? WorkingWithAiKind.Available
    : WorkingWithAiKind.Processing;
}
