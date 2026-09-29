import { ORG_ONBOARDING_STEPS } from "@/lib/constants/onboarding";
import type { OrgOnboardingStep } from "@/lib/enums/onboarding";
import {
  buildOrgOnboardingRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveNextOnboardingRouteInput = {
  slug: string;
  /** Null right after the workspace is created, before any step. */
  currentStep: OrgOnboardingStep | null;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Always exits to the workspace overview rather than resolveIntentHome, which
// would send an assessment-intent creator to their candidate dashboard.
/** The page after an onboarding step: the next step, or the workspace overview after the last. */
export function resolveNextOnboardingRoute({
  slug,
  currentStep,
}: ResolveNextOnboardingRouteInput): string {
  const nextStep =
    ORG_ONBOARDING_STEPS[
      currentStep === null ? 0 : ORG_ONBOARDING_STEPS.indexOf(currentStep) + 1
    ];
  return nextStep === undefined
    ? buildOrgRoute({ slug })
    : buildOrgOnboardingRoute({ slug, step: nextStep });
}
