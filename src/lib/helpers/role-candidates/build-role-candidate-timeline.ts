import {
  RoleCandidateAssessmentMilestone,
  RoleCandidateStatus,
  RoleCandidateTimelineEntryKind,
} from "@/lib/enums/role-candidates";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type {
  BuildRoleCandidateTimelineInput,
  RoleCandidateAssessmentEntry,
  RoleCandidateTimelineEntry,
} from "@/lib/types/role-candidates";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One entry per step an assessment has reached, skipping the ones it has not. */
function toAssessmentEntries(
  assessment: AssessmentSummary,
): RoleCandidateAssessmentEntry[] {
  const { invitedAt, startedAt, submittedAt, completedAt } =
    assessment.milestones;
  const reached = [
    { milestone: RoleCandidateAssessmentMilestone.Sent, occurredAt: invitedAt },
    { milestone: RoleCandidateAssessmentMilestone.Started, occurredAt: startedAt },
    { milestone: RoleCandidateAssessmentMilestone.Submitted, occurredAt: submittedAt },
    { milestone: RoleCandidateAssessmentMilestone.Completed, occurredAt: completedAt },
  ];

  return reached.flatMap(({ milestone, occurredAt }) =>
    occurredAt === null
      ? []
      : [
          {
            id: `${assessment.id}:${milestone}`,
            kind: RoleCandidateTimelineEntryKind.Assessment,
            occurredAt,
            assessmentId: assessment.id,
            briefTitle: assessment.briefTitle,
            milestone,
          },
        ],
  );
}

/** Turn a role candidate's arrival, its assessments and its decision into one list, newest first. */
export function buildRoleCandidateTimeline({
  roleCandidate,
  assessments,
}: BuildRoleCandidateTimelineInput): RoleCandidateTimelineEntry[] {
  const decision: RoleCandidateTimelineEntry[] =
    roleCandidate.status === RoleCandidateStatus.Active
      ? []
      : [
          {
            id: `${roleCandidate.roleCandidateId}:status`,
            kind: RoleCandidateTimelineEntryKind.StatusChanged,
            occurredAt: roleCandidate.updatedAt,
            status: roleCandidate.status,
          },
        ];

  return [
    {
      id: `${roleCandidate.roleCandidateId}:created`,
      kind: RoleCandidateTimelineEntryKind.Created,
      occurredAt: roleCandidate.createdAt,
      actorName: roleCandidate.createdByName,
    } satisfies RoleCandidateTimelineEntry,
    ...assessments.flatMap(toAssessmentEntries),
    ...decision,
  ].sort(
    (left, right) => right.occurredAt.getTime() - left.occurredAt.getTime(),
  );
}
