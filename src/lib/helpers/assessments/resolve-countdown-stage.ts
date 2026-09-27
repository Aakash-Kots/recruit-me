import {
  ASSESSMENT_COUNTDOWN_URGENT_MS,
  ASSESSMENT_COUNTDOWN_WARNING_MS,
} from "@/lib/constants/assessments";
import { AssessmentCountdownStage } from "@/lib/enums/assessments";
import { isDeadlinePassed } from "@/lib/helpers/assessments/is-deadline-passed";
import type { ResolveCountdownStageInput } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** How close a running timed assessment is to time-up at `now`. */
export function resolveCountdownStage({
  dueAt,
  now,
}: ResolveCountdownStageInput): AssessmentCountdownStage {
  if (isDeadlinePassed({ deadline: dueAt, now })) {
    return AssessmentCountdownStage.TimeUp;
  }
  const remainingMs = dueAt.getTime() - now.getTime();
  if (remainingMs <= ASSESSMENT_COUNTDOWN_URGENT_MS) {
    return AssessmentCountdownStage.Urgent;
  }
  if (remainingMs <= ASSESSMENT_COUNTDOWN_WARNING_MS) {
    return AssessmentCountdownStage.Warning;
  }
  return AssessmentCountdownStage.Running;
}
