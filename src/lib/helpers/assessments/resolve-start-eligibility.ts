import {
  AssessmentKind,
  AssessmentRepositoryStatus,
  AssessmentStartEligibility,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { isDeadlinePassed } from "@/lib/helpers/assessments/is-deadline-passed";
import type { ResolveStartEligibilityInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The window is checked before GitHub access, so a closed window never asks the
// candidate to go accept an invite they can no longer use.
/** Whether a candidate can press Start on a timed assessment at `now`, and if not, why. */
export function resolveStartEligibility({
  kind,
  status,
  startBy,
  repositoryStatus,
  isRecordingRequired,
  isRecordingLive,
  now,
}: ResolveStartEligibilityInput): AssessmentStartEligibility {
  if (status !== AssessmentStatus.Ready) {
    return AssessmentStartEligibility.NotReady;
  }
  if (startBy !== null && isDeadlinePassed({ deadline: startBy, now })) {
    return AssessmentStartEligibility.StartWindowClosed;
  }
  if (
    kind === AssessmentKind.Code &&
    repositoryStatus !== AssessmentRepositoryStatus.CollaboratorAccepted
  ) {
    return AssessmentStartEligibility.AwaitingGithubInvite;
  }
  // Last, since the pre-flight only makes sense once nothing else blocks Start.
  if (isRecordingRequired && !isRecordingLive) {
    return AssessmentStartEligibility.RecordingNotLive;
  }
  return AssessmentStartEligibility.Eligible;
}
