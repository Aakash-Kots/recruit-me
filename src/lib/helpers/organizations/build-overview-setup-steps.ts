import { WorkspaceMilestone } from "@/lib/enums/onboarding";
import {
  OverviewSetupStepKey,
  OverviewSetupStepState,
} from "@/lib/enums/organizations";
import type {
  BuildOverviewSetupStepsInput,
  OverviewSetupStep,
} from "@/lib/types/organizations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Connecting GitHub is never locked: it gates only sending, so a manager can
// do it at any point, and the checklist says so rather than forcing an order.
/** The overview's getting-started checklist, done steps first, each marked for the viewer, with the first takeable one as next. */
export function buildOverviewSetupSteps({
  progress,
  isManager,
}: BuildOverviewSetupStepsInput): OverviewSetupStep[] {
  const { milestones, isGithubConnected } = progress;
  const hasRole = milestones.includes(WorkspaceMilestone.HasRole);
  const hasActiveRoleAssessment = milestones.includes(
    WorkspaceMilestone.HasPublishedAssessment,
  );
  const hasSentAssessment = milestones.includes(
    WorkspaceMilestone.HasSentAssessment,
  );
  const steps = [
    {
      key: OverviewSetupStepKey.CreateRole,
      isDone: hasRole,
      isLocked: false,
      needsManager: false,
    },
    {
      key: OverviewSetupStepKey.AddAssessment,
      isDone: hasActiveRoleAssessment,
      isLocked: !hasRole,
      needsManager: true,
    },
    {
      key: OverviewSetupStepKey.ConnectGithub,
      isDone: isGithubConnected,
      isLocked: false,
      needsManager: true,
    },
    {
      key: OverviewSetupStepKey.SendAssessment,
      isDone: hasSentAssessment,
      isLocked: !hasActiveRoleAssessment || !isGithubConnected,
      needsManager: true,
    },
  ].map(({ key, isDone, isLocked, needsManager }) => ({
    key,
    state: isDone
      ? OverviewSetupStepState.Done
      : isLocked
        ? OverviewSetupStepState.Locked
        : needsManager && !isManager
          ? OverviewSetupStepState.NeedsManager
          : OverviewSetupStepState.Open,
  }));

  const nextIndex = steps.findIndex(
    (step) => step.state === OverviewSetupStepState.Open,
  );
  const marked = steps.map((step, index) =>
    index === nextIndex ? { ...step, state: OverviewSetupStepState.Next } : step,
  );
  return [
    ...marked.filter((step) => step.state === OverviewSetupStepState.Done),
    ...marked.filter((step) => step.state !== OverviewSetupStepState.Done),
  ];
}
