import {
  ONBOARDING_TOUR_STEPS,
  SIDEBAR_TOUR_TARGETS,
} from "@/lib/constants/onboarding-tour";
import { TourPlacement } from "@/lib/enums/guided-tour";
import {
  TourCondition,
  TourTarget,
  UserPrimaryIntent,
} from "@/lib/enums/onboarding";
import type {
  PendingTourStep,
  ResolvePendingTourStepInput,
} from "@/lib/types/onboarding";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A step whose targets aren't all on screen waits for them rather than blocking
// the steps after it, and a milestone passed while away still fires once.
/** The first guided-tour step this viewer should see now, or null when none is ready. */
export function resolvePendingTourStep({
  intent,
  isDismissed,
  isOwner,
  isGithubConnected,
  isMobile,
  milestones,
  seenSteps,
  mountedTargets,
}: ResolvePendingTourStepInput): PendingTourStep | null {
  if (isDismissed) return null;

  const conditionsMet: Record<TourCondition, boolean> = {
    [TourCondition.GithubNotConnected]: !isGithubConnected,
  };

  const readySteps = ONBOARDING_TOUR_STEPS.filter(
    (definition) =>
      definition.audience === intent &&
      (definition.audience !== UserPrimaryIntent.Hiring || isOwner) &&
      !seenSteps.includes(definition.step) &&
      (definition.firesWhen === null ||
        milestones.includes(definition.firesWhen)) &&
      (definition.expiresWhen === null ||
        !milestones.includes(definition.expiresWhen)),
  )
    .map((definition) => ({
      step: definition.step,
      targets: definition.targets
        .filter(
          ({ onlyIf }) => onlyIf === undefined || conditionsMet[onlyIf],
        )
        .map((target) =>
          isMobile && SIDEBAR_TOUR_TARGETS.includes(target.target)
            ? {
                ...target,
                target: TourTarget.SidebarTrigger,
                placement: TourPlacement.BottomStart,
              }
            : target,
        ),
    }))
    .filter(
      ({ targets }) =>
        targets.length > 0 &&
        targets.every(({ target }) => mountedTargets.includes(target)),
    );

  return readySteps[0] ?? null;
}
