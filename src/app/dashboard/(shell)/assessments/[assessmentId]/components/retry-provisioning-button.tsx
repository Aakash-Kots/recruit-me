"use client";

import { ArrowClockwise } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useCandidateAssessmentActions } from "@/hooks/use-candidate-assessment-actions";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RetryProvisioningButtonProps = {
  assessmentId: string;
  /** Runs after the retry was sent, before the route refreshes. */
  onRetried?: () => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A test affordance: provisioning has no automatic retry from the candidate side
// yet, so this re-sends the event when a run has failed and left the assessment
// stuck at accepted.
/** Re-run repository provisioning for a stuck assessment. */
export function RetryProvisioningButton({
  assessmentId,
  onRetried,
}: RetryProvisioningButtonProps) {
  const router = useRouter();
  const { retryProvisioning } = useCandidateAssessmentActions();
  const [isRetrying, setIsRetrying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleRetry() {
    setIsRetrying(true);
    setErrorMessage(null);
    const result = await retryProvisioning({ assessmentId });
    if (!result.ok) {
      setIsRetrying(false);
      setErrorMessage(result.error.message);
      return;
    }
    onRetried?.();
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-fit cursor-pointer"
        disabled={isRetrying}
        onClick={handleRetry}
      >
        <ArrowClockwise aria-hidden />
        {isRetrying ? "Retrying…" : "Try again"}
      </Button>
      {errorMessage === null ? null : (
        <span className="text-destructive text-xs">{errorMessage}</span>
      )}
    </div>
  );
}
