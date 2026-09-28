"use client";

import { CheckCircle } from "@phosphor-icons/react";
import { useState } from "react";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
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
  /** Completes the assessment; the header shows it completed at once. */
  onComplete: () => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The header's Complete button: closes a submitted assessment for good. */
export function CompleteAssessmentDialog({
  onComplete,
}: CompleteAssessmentDialogProps) {
  const [isOpen, setIsOpen] = useState(false);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsOpen(false);
    onComplete();
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <GlassIconButton variant={GlassIconButtonVariant.Primary} label="Complete">
          <CheckCircle aria-hidden />
        </GlassIconButton>
      </DialogTrigger>

      <DialogContent>
        <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>Complete this assessment?</DialogTitle>
            <DialogDescription>
              Closes the assessment for good. Record the decision on the
              candidate from their candidate page.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <PrimaryCtaButton type="submit" className="cursor-pointer">
              Complete assessment
            </PrimaryCtaButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
