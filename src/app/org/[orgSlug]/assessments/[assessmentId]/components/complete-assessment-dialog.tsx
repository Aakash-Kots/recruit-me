"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { completeWorkspaceAssessment } from "@/app/org/[orgSlug]/actions";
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

type CompleteAssessmentDialogProps = {
  organizationId: string;
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The header's Complete button: closes a submitted assessment for good. */
export function CompleteAssessmentDialog({
  organizationId,
  assessmentId,
}: CompleteAssessmentDialogProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsBusy(true);
    setErrorMessage(null);

    const result = await completeWorkspaceAssessment({
      organizationId,
      assessmentId,
    });
    setIsBusy(false);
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
        <Button type="button" size="sm" className="cursor-pointer">
          Complete
        </Button>
      </DialogTrigger>

      <DialogContent>
        <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Complete this assessment?</DialogTitle>
            <DialogDescription>
              Closes the assessment for good. Record the decision on the
              candidate from their lead.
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
              type="submit"
              disabled={isBusy}
              className="cursor-pointer"
            >
              {isBusy ? "Completing…" : "Complete assessment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
