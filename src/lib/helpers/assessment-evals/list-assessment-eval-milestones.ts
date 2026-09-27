import { AssessmentEvalMilestone } from "@/lib/enums/assessment-evals";
import type {
  AssessmentEvalMilestoneAt,
  AssessmentEvalMilestoneTimes,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The judge's rendering and the key resolver both read this, so a `T:` key is
// shown exactly when it resolves.
/** The milestones an assessment has reached, in lifecycle order, with when each happened. */
export function listAssessmentEvalMilestones(
  times: AssessmentEvalMilestoneTimes,
): AssessmentEvalMilestoneAt[] {
  const candidates: [AssessmentEvalMilestone, Date | null][] = [
    [AssessmentEvalMilestone.Invited, times.invitedAt],
    [AssessmentEvalMilestone.Accepted, times.acceptedAt],
    [AssessmentEvalMilestone.StartBy, times.startBy],
    [AssessmentEvalMilestone.Started, times.startedAt],
    [AssessmentEvalMilestone.Due, times.dueAt],
    [AssessmentEvalMilestone.Submitted, times.submittedAt],
  ];
  return candidates.flatMap(([milestone, at]) =>
    at === null ? [] : [{ milestone, at }],
  );
}
