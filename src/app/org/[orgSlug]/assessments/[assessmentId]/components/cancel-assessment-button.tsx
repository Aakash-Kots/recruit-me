"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { cancelWorkspaceAssessment } from "@/app/org/[orgSlug]/actions";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shadcn-components/dialog";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CancelAssessmentButtonProps = {
  organizationId: string;
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A confirmation step rather than a bare button: cancelling freezes a candidate
// out of a repository they may be working in, which is not an accidental click.
/** Cancel an assessment, after confirming, and refresh the page. */
export function CancelAssessmentButton({
  organizationId,
  assessmentId,
}: CancelAssessmentButtonProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleCancel() {
    setIsSubmitting(true);
    setErrorMessage(null);

    const result = await cancelWorkspaceAssessment({
      organizationId,
      assessmentId,
    });
    setIsSubmitting(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    setIsOpen(false);
    router.refresh();
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="cursor-pointer">
          Cancel assessment
        </Button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel this assessment?</DialogTitle>
          <DialogDescription>
            The candidate loses push access to the repository, keeping only read
            access. This cannot be undone.
          </DialogDescription>
        </DialogHeader>

        {errorMessage === null ? null : (
          <Alert variant="destructive">
            <Warning />
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="cursor-pointer"
            disabled={isSubmitting}
            onClick={() => setIsOpen(false)}
          >
            Keep it open
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="cursor-pointer"
            disabled={isSubmitting}
            onClick={handleCancel}
          >
            {isSubmitting ? "Cancelling…" : "Cancel assessment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
