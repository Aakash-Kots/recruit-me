"use client";

import { useOnboardingTourHydrated } from "@/hooks/use-onboarding-tour-hydrated";
import { AppShellContext } from "@/lib/enums/app-shell";
import { GuidedTourAdvance } from "@/lib/enums/guided-tour";
import { readSeenTourSteps } from "@/lib/helpers/onboarding/read-seen-tour-steps";
import { resolvePendingTourStep } from "@/lib/helpers/onboarding/resolve-pending-tour-step";
import type {
  UserOnboardingState,
  WorkspaceSetupProgress,
} from "@/lib/types/onboarding";
import { useSidebar } from "@/shadcn-components/sidebar";
import { GuidedTour } from "@/shared-components/guided-tour";
import { useOnboardingTourStore } from "@/stores/onboarding-tour-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OnboardingTourHostProps =
  | {
      context: AppShellContext.Candidate;
      userId: string;
      onboarding: UserOnboardingState;
    }
  | {
      context: AppShellContext.Workspace;
      userId: string;
      onboarding: UserOnboardingState;
      isOwner: boolean;
      progress: WorkspaceSetupProgress;
    };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Plays the next guided-tour step this viewer hasn't seen, once its targets are on screen. */
export function OnboardingTourHost(props: OnboardingTourHostProps) {
  const { userId, onboarding } = props;
  const hasHydrated = useOnboardingTourHydrated();
  const persistedUserId = useOnboardingTourStore((store) => store.userId);
  const persistedSeenSteps = useOnboardingTourStore((store) => store.seenSteps);
  const mountedTargets = useOnboardingTourStore(
    (store) => store.mountedTargets,
  );
  const markSeen = useOnboardingTourStore((store) => store.markSeen);
  const { isMobile } = useSidebar();

  if (!hasHydrated || onboarding.primaryIntent === null) return null;

  const isWorkspace = props.context === AppShellContext.Workspace;
  const pending = resolvePendingTourStep({
    intent: onboarding.primaryIntent,
    isDismissed: onboarding.tourDismissedAt !== null,
    isOwner: isWorkspace && props.isOwner,
    isGithubConnected: isWorkspace && props.progress.isGithubConnected,
    isMobile,
    milestones: isWorkspace ? props.progress.milestones : [],
    seenSteps: readSeenTourSteps({
      persisted: { userId: persistedUserId, seenSteps: persistedSeenSteps },
      userId,
    }),
    mountedTargets,
  });

  if (pending === null) return null;

  return (
    <GuidedTour
      tourId={pending.step}
      steps={pending.targets.map((target) => ({
        selector: `[data-tour="${target.target}"]`,
        placement: target.placement,
        advance: GuidedTourAdvance.Next,
        title: target.title,
        body: target.body,
      }))}
      onEnd={() => markSeen({ userId, step: pending.step })}
    />
  );
}
