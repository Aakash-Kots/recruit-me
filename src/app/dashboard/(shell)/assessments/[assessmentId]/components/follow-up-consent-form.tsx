"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { consentToAssessmentFollowUp } from "@/app/dashboard/actions";
import { buildFollowUpRoute } from "@/lib/helpers/routes/build-candidate-assessment-route";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Label } from "@/shadcn-components/label";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpConsentFormProps = {
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Consent is stored before the follow-up opens, and opening it starts nothing:
// the take begins only once the candidate shares their camera and screen there.
/** Agree to be recorded and open the follow-up. */
export function FollowUpConsentForm({
  assessmentId,
}: FollowUpConsentFormProps) {
  const router = useRouter();
  const [isAcknowledged, setIsAcknowledged] = useState(false);
  const [isOpening, setIsOpening] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleOpenFollowUp() {
    setIsOpening(true);
    setErrorMessage(null);
    const result = await consentToAssessmentFollowUp({
      assessmentId,
      acknowledgedRecording: true,
    });
    if (!result.ok) {
      setIsOpening(false);
      setErrorMessage(result.error.message);
      return;
    }
    router.push(buildFollowUpRoute({ assessmentId }));
  }

  return (
    <div className="flex flex-col gap-4">
      {errorMessage === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      <Label className="flex cursor-pointer items-start gap-2.5 text-sm text-pretty">
        <input
          type="checkbox"
          checked={isAcknowledged}
          onChange={(event) => setIsAcknowledged(event.target.checked)}
          className="accent-primary mt-0.5 size-4 cursor-pointer"
        />
        I understand my camera, microphone, and screen are recorded while I
        answer.
      </Label>

      <PrimaryCtaButton
        type="button"
        className="w-fit cursor-pointer"
        disabled={!isAcknowledged || isOpening}
        onClick={handleOpenFollowUp}
      >
        {isOpening ? "Opening…" : "Open follow-up"}
      </PrimaryCtaButton>
    </div>
  );
}
