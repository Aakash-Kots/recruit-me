"use client";

import { ArrowClockwise } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { retryAssessmentProvisioningWork } from "@/app/dashboard/actions";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RetryProvisioningButtonProps = {
  assessmentId: string;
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
}: RetryProvisioningButtonProps) {
  const router = useRouter();
  const [isRetrying, setIsRetrying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleRetry() {
    setIsRetrying(true);
    setErrorMessage(null);
    const result = await retryAssessmentProvisioningWork({ assessmentId });
    if (!result.ok) {
      setIsRetrying(false);
      setErrorMessage(result.error.message);
      return;
    }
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
        {isRetrying ? "Retrying…" : "Retry provisioning"}
      </Button>
      {errorMessage === null ? null : (
        <span className="text-destructive text-xs">{errorMessage}</span>
      )}
    </div>
  );
}
