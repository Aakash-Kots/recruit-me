"use client";

import { DotsThree, Prohibit, Warning } from "@phosphor-icons/react";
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
} from "@/shadcn-components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentActionsMenuProps = {
  organizationId: string;
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The dialog sits beside the menu, not inside it: the menu unmounts its items as
// it closes, which would take a nested dialog down with it.
/** The header's overflow menu; cancel freezes the candidate out of their repository, so it confirms first. */
export function AssessmentActionsMenu({
  organizationId,
  assessmentId,
}: AssessmentActionsMenuProps) {
  const router = useRouter();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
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

    setIsConfirmOpen(false);
    router.refresh();
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="More actions"
            className="cursor-pointer"
          >
            <DotsThree aria-hidden weight="bold" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            variant="destructive"
            className="cursor-pointer"
            onSelect={() => setIsConfirmOpen(true)}
          >
            <Prohibit aria-hidden />
            Cancel assessment
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel this assessment?</DialogTitle>
            <DialogDescription>
              The candidate loses push access to the repository, keeping only
              read access. This cannot be undone.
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
              onClick={() => setIsConfirmOpen(false)}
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
    </>
  );
}
