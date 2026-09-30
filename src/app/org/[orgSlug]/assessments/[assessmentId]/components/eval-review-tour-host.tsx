"use client";

import { useState } from "react";
import { useEvalReportUrlState } from "@/hooks/use-eval-report-url-state";
import { useIsWideLayout } from "@/hooks/use-is-wide-layout";
import { useOnboardingTourHydrated } from "@/hooks/use-onboarding-tour-hydrated";
import { EVAL_REVIEW_TOUR_STEPS } from "@/lib/constants/onboarding-tour";
import { TourStep } from "@/lib/enums/onboarding";
import { readSeenTourSteps } from "@/lib/helpers/onboarding/read-seen-tour-steps";
import { GuidedTour } from "@/shared-components/guided-tour";
import { useOnboardingTourStore } from "@/stores/onboarding-tour-store";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalReviewTourHostProps = {
  userId: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Temporary while the tour copy is finalised: plays on every visit. Delete
// before merging.
const IS_REPLAYED_EVERY_VISIT = true;

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Wide screens only: narrower ones show the evidence pane as a sheet the tour
// can't spotlight. A visit that lands with the inspector already open (a shared
// link) sits the tour out, and closing the inspector mid-tour (browser Back)
// drops it for this visit, since every later step lives inside it.
/** Plays the eval-review tour on an assessment with a completed eval, once per viewer. */
export function EvalReviewTourHost({ userId }: EvalReviewTourHostProps) {
  const hasHydrated = useOnboardingTourHydrated();
  const persistedUserId = useOnboardingTourStore((store) => store.userId);
  const persistedSeenSteps = useOnboardingTourStore((store) => store.seenSteps);
  const markSeen = useOnboardingTourStore((store) => store.markSeen);
  const isWide = useIsWideLayout();
  const { openEval } = useEvalReportUrlState();
  const [isStartedClosed] = useState(() => openEval === null);
  const [hasOpenedInspector, setHasOpenedInspector] = useState(false);
  if (openEval !== null && !hasOpenedInspector) setHasOpenedInspector(true);

  const isSeen = readSeenTourSteps({
    persisted: { userId: persistedUserId, seenSteps: persistedSeenSteps },
    userId,
  }).includes(TourStep.EvalReview);
  const isInspectorClosedMidTour = hasOpenedInspector && openEval === null;

  if (
    !hasHydrated ||
    (isSeen && !IS_REPLAYED_EVERY_VISIT) ||
    !isWide ||
    !isStartedClosed ||
    isInspectorClosedMidTour
  ) {
    return null;
  }

  return (
    <GuidedTour
      tourId={TourStep.EvalReview}
      steps={EVAL_REVIEW_TOUR_STEPS}
      onEnd={() => markSeen({ userId, step: TourStep.EvalReview })}
    />
  );
}
