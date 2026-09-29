"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { TIMED_ASSESSMENT_DEMO_PROVISIONING_STEP_MS } from "@/lib/constants/timed-assessment-demo";
import { AssessmentProvisioningOutcome } from "@/lib/enums/assessments";
import { TimedAssessmentDemoStage } from "@/lib/enums/timed-assessment-demo";
import { buildAssessmentProvisioningSteps } from "@/lib/helpers/assessments/build-assessment-provisioning-steps";
import { buildTimedAssessmentDemoHref } from "@/lib/helpers/timed-assessment-demo/build-timed-assessment-demo-href";
import { toTimedAssessmentDemoScenario } from "@/lib/helpers/timed-assessment-demo/to-timed-assessment-demo-scenario";
import type {
  AssessmentProvisioningFeed,
  UseAssessmentProvisioningFeedInput,
} from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Walks the same steps a real run of this environment takes, one per tick, then
// moves the demo on to the GitHub invite as a settled run's refresh would.
/** A stand-in provisioning feed for the dev timed-assessment demo. */
export function useTimedAssessmentDemoProvisioningFeed({
  environment,
}: UseAssessmentProvisioningFeedInput): AssessmentProvisioningFeed {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [startedAt] = useState(() => new Date().toISOString());
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const steps = buildAssessmentProvisioningSteps({
    environment,
    isTemplated: false,
  });
  const isFinished = activeStepIndex >= steps.length;
  const awaitingInviteHref = buildTimedAssessmentDemoHref({
    ...toTimedAssessmentDemoScenario(Object.fromEntries(searchParams)),
    stage: TimedAssessmentDemoStage.AwaitingGithubInvite,
  });

  // The external system is the wall clock standing in for the workflow's steps.
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      if (isFinished) {
        router.push(awaitingInviteHref);
        return;
      }
      setActiveStepIndex((index) => index + 1);
    }, TIMED_ASSESSMENT_DEMO_PROVISIONING_STEP_MS);
    return () => window.clearTimeout(timeoutId);
  }, [activeStepIndex, awaitingInviteHref, isFinished, router]);

  const activeStep = steps[Math.min(activeStepIndex, steps.length - 1)];
  return {
    progress:
      activeStep === undefined
        ? null
        : {
            steps,
            activeStep,
            outcome: isFinished
              ? AssessmentProvisioningOutcome.Succeeded
              : AssessmentProvisioningOutcome.Running,
            attempt: 0,
            startedAt,
          },
    isStalled: false,
    reconnect: () => setActiveStepIndex(0),
  };
}
