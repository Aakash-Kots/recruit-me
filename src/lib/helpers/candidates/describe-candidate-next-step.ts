import { AssessmentStatus } from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import type {
  CandidateNextStep,
  DescribeCandidateNextStepInput,
} from "@/lib/types/candidates";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** The single next thing to know about a candidate, or null when nothing is pending. */
export function describeCandidateNextStep({
  assessment,
  now,
}: DescribeCandidateNextStepInput): CandidateNextStep | null {
  if (assessment !== null) {
    const title = assessment.briefTitle;
    const { dueAt, startBy, invitationExpiresAt } = assessment;

    switch (assessment.status) {
      case AssessmentStatus.Accepted:
      case AssessmentStatus.InProgress:
        if (dueAt === null) return { tone: StatusTone.Green, label: `${title} in progress` };
        return assessment.isOverdue
          ? {
              tone: StatusTone.Red,
              label: `${title} overdue by ${formatTimeDistance({ from: dueAt, to: now })}`,
            }
          : {
              tone: StatusTone.Green,
              label: `${title} due in ${formatTimeDistance({ from: now, to: dueAt })}`,
            };
      case AssessmentStatus.Ready:
        if (assessment.isOverdue) {
          return { tone: StatusTone.Red, label: `${title} was never started` };
        }
        if (startBy === null) return { tone: StatusTone.Gray, label: `${title} ready to start` };
        return {
          tone: StatusTone.Gray,
          label: `${title} ready · start window closes in ${formatTimeDistance({ from: now, to: startBy })}`,
        };
      case AssessmentStatus.Submitted:
        return { tone: StatusTone.Amber, label: `${title} submitted · awaiting review` };
      case AssessmentStatus.Invited:
        if (invitationExpiresAt === null || invitationExpiresAt <= now) {
          return { tone: StatusTone.Gray, label: `${title} invitation sent` };
        }
        return {
          tone: StatusTone.Gray,
          label: `${title} invitation expires in ${formatTimeDistance({ from: now, to: invitationExpiresAt })}`,
        };
      default:
        break;
    }
  }

  return null;
}
