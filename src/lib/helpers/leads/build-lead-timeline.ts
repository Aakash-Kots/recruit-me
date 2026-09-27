import {
  LeadAssessmentMilestone,
  LeadStatus,
  LeadTimelineEntryKind,
} from "@/lib/enums/leads";
import type { AssessmentSummary } from "@/lib/types/assessments";
import type {
  BuildLeadTimelineInput,
  LeadAssessmentEntry,
  LeadTimelineEntry,
} from "@/lib/types/leads";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** One entry per step an assessment has reached, skipping the ones it has not. */
function toAssessmentEntries(
  assessment: AssessmentSummary,
): LeadAssessmentEntry[] {
  const { invitedAt, startedAt, submittedAt, completedAt } =
    assessment.milestones;
  const reached = [
    { milestone: LeadAssessmentMilestone.Sent, occurredAt: invitedAt },
    { milestone: LeadAssessmentMilestone.Started, occurredAt: startedAt },
    { milestone: LeadAssessmentMilestone.Submitted, occurredAt: submittedAt },
    { milestone: LeadAssessmentMilestone.Completed, occurredAt: completedAt },
  ];

  return reached.flatMap(({ milestone, occurredAt }) =>
    occurredAt === null
      ? []
      : [
          {
            id: `${assessment.id}:${milestone}`,
            kind: LeadTimelineEntryKind.Assessment,
            occurredAt,
            assessmentId: assessment.id,
            briefTitle: assessment.briefTitle,
            milestone,
          },
        ],
  );
}

/** Turn a lead's arrival, its assessments and its decision into one list, newest first. */
export function buildLeadTimeline({
  lead,
  assessments,
}: BuildLeadTimelineInput): LeadTimelineEntry[] {
  const decision: LeadTimelineEntry[] =
    lead.status === LeadStatus.Active
      ? []
      : [
          {
            id: `${lead.leadId}:status`,
            kind: LeadTimelineEntryKind.StatusChanged,
            occurredAt: lead.updatedAt,
            status: lead.status,
          },
        ];

  return [
    {
      id: `${lead.leadId}:created`,
      kind: LeadTimelineEntryKind.Created,
      occurredAt: lead.createdAt,
      actorName: lead.createdByName,
    } satisfies LeadTimelineEntry,
    ...assessments.flatMap(toAssessmentEntries),
    ...decision,
  ].sort(
    (left, right) => right.occurredAt.getTime() - left.occurredAt.getTime(),
  );
}
