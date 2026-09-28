import { WorkspaceMilestone } from "@/lib/enums/onboarding";
import type { WorkspaceSetupFlags } from "@/lib/types/onboarding";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Sending needs a published assessment, so a sent one keeps the published
// milestone: un-publishing the only assessment afterwards must not hide Search.
/** The milestones a workspace has reached, given which setup facts hold for it. */
export function toWorkspaceMilestones({
  hasRole,
  hasDraftAssessment,
  hasActiveAssessment,
  hasSentAssessment,
}: WorkspaceSetupFlags): WorkspaceMilestone[] {
  return [
    { milestone: WorkspaceMilestone.HasRole, isReached: hasRole },
    {
      milestone: WorkspaceMilestone.HasDraftAssessment,
      isReached: hasDraftAssessment,
    },
    {
      milestone: WorkspaceMilestone.HasPublishedAssessment,
      isReached: hasActiveAssessment || hasSentAssessment,
    },
    {
      milestone: WorkspaceMilestone.HasSentAssessment,
      isReached: hasSentAssessment,
    },
  ]
    .filter(({ isReached }) => isReached)
    .map(({ milestone }) => milestone);
}
