"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { submitAssessmentWork } from "@/app/dashboard/actions";
import { useAssessmentRecordingSession } from "@/hooks/use-assessment-recording-session";
import { ASSESSMENT_RECORDING_SUBMIT_FLUSH_TIMEOUT_MS } from "@/lib/constants/assessment-recordings";
import {
  AssessmentRecordingEndReason,
  RecorderStatus,
} from "@/lib/enums/assessment-recordings";
import { SubmitAssessmentPhase } from "@/lib/enums/assessments";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shadcn-components/alert-dialog";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SubmitAssessmentFormProps = {
  assessmentId: string;
};

type DescribeSubmitButtonInput = {
  phase: SubmitAssessmentPhase;
  pendingUploadCount: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function describeSubmitButton({
  phase,
  pendingUploadCount,
}: DescribeSubmitButtonInput): string {
  switch (phase) {
    case SubmitAssessmentPhase.Idle:
      return "Submit assessment";
    case SubmitAssessmentPhase.SavingRecording:
      return pendingUploadCount > 0
        ? `Saving recording (${pendingUploadCount} left)…`
        : "Saving recording…";
    case SubmitAssessmentPhase.Submitting:
      return "Submitting…";
  }
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Submitting freezes the repository and cannot be undone, so it sits behind an
// explicit confirmation. A recorded attempt ends its take and gives the upload
// queue a bounded head start first; what is left uploads inside the grace.
/** Confirm and submit the assessment as the candidate's final work. */
export function SubmitAssessmentForm({
  assessmentId,
}: SubmitAssessmentFormProps) {
  const router = useRouter();
  const recorder = useAssessmentRecordingSession();
  const [phase, setPhase] = useState(SubmitAssessmentPhase.Idle);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const isSubmitting = phase !== SubmitAssessmentPhase.Idle;

  async function handleConfirm() {
    setIsConfirmOpen(false);
    setErrorMessage(null);
    if (recorder !== null) {
      setPhase(SubmitAssessmentPhase.SavingRecording);
      if (recorder.status === RecorderStatus.Recording) {
        await recorder.stop(AssessmentRecordingEndReason.Completed);
      }
      await Promise.race([
        recorder.flush(),
        new Promise((resolve) =>
          window.setTimeout(resolve, ASSESSMENT_RECORDING_SUBMIT_FLUSH_TIMEOUT_MS),
        ),
      ]);
    }
    setPhase(SubmitAssessmentPhase.Submitting);
    const result = await submitAssessmentWork({ assessmentId });
    if (!result.ok) {
      setPhase(SubmitAssessmentPhase.Idle);
      setErrorMessage(result.error.message);
      // The capture is still live, so the candidate keeps working on a new take;
      // if it cannot begin, the resume gate takes over.
      if (recorder !== null) void recorder.start();
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground text-sm text-pretty">
        Push your work to the default branch first. Submitting records its
        latest commit as your final work.
      </p>

      {errorMessage === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}

      <AlertDialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <AlertDialogTrigger asChild>
          <PrimaryCtaButton className="w-fit cursor-pointer" disabled={isSubmitting}>
            {describeSubmitButton({
              phase,
              pendingUploadCount: recorder?.pendingUploadCount ?? 0,
            })}
          </PrimaryCtaButton>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Submit your assessment?</AlertDialogTitle>
            <AlertDialogDescription>
              Your repository becomes read-only and the time window closes. You
              can&apos;t undo this.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="cursor-pointer">
              Cancel
            </AlertDialogCancel>
            {/* AlertDialogAction can't take the glass styling, so the dialog is
                controlled and this closes it by hand. */}
            <PrimaryCtaButton className="cursor-pointer" onClick={handleConfirm}>
              Submit
            </PrimaryCtaButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
