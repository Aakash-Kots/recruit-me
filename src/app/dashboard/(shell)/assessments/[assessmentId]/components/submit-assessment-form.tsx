"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { submitAssessmentWork } from "@/app/dashboard/actions";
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

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Submitting freezes the repository and cannot be undone, so it sits behind an
// explicit confirmation.
/** Confirm and submit the assessment as the candidate's final work. */
export function SubmitAssessmentForm({
  assessmentId,
}: SubmitAssessmentFormProps) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  async function handleConfirm() {
    setIsConfirmOpen(false);
    setIsSubmitting(true);
    setErrorMessage(null);
    const result = await submitAssessmentWork({ assessmentId });
    if (!result.ok) {
      setIsSubmitting(false);
      setErrorMessage(result.error.message);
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
            {isSubmitting ? "Submitting…" : "Submit assessment"}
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
