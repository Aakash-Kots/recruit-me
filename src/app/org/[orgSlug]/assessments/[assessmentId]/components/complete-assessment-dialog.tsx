"use client";

import { CheckCircle } from "@phosphor-icons/react";
import { useState } from "react";
import { AssessmentFollowUpStatus } from "@/lib/enums/assessment-follow-ups";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";
import type { AssessmentFollowUpSummary } from "@/lib/types/assessment-follow-ups";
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
  candidateName: string;
  /** The follow-up the submission opened, which completing closes if still open. */
  followUp: AssessmentFollowUpSummary | null;
  /** The zone the sender set deadlines in, so every render shows the same wall clock. */
  displayTimeZone: string;
  /** Completes the assessment; the header shows it completed at once. */
  onComplete: () => void;
};

type DescribeFollowUpClosureInput = {
  candidateName: string;
  followUp: AssessmentFollowUpSummary | null;
  displayTimeZone: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** What completing does to a follow-up still open, or null when there is none. */
function describeFollowUpClosure({
  candidateName,
  followUp,
  displayTimeZone,
}: DescribeFollowUpClosureInput): string | null {
  switch (followUp?.status) {
    case AssessmentFollowUpStatus.Pending:
      return `${candidateName} hasn't recorded their follow-up (due ${formatDateTime({ value: followUp.dueAt, timeZone: displayTimeZone })}). Completing closes it.`;
    case AssessmentFollowUpStatus.InProgress:
      return `${candidateName} is recording their follow-up right now. Completing ends it.`;
    default:
      return null;
  }
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The header's Complete button: closes a submitted assessment for good. */
export function CompleteAssessmentDialog({
  candidateName,
  followUp,
  displayTimeZone,
  onComplete,
}: CompleteAssessmentDialogProps) {
  const [isOpen, setIsOpen] = useState(false);
  const followUpClosure = describeFollowUpClosure({
    candidateName,
    followUp,
    displayTimeZone,
  });

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsOpen(false);
    onComplete();
  }

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <GlassIconButton
          variant={GlassIconButtonVariant.Primary}
          label="Complete"
        >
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
              {followUpClosure === null ? null : ` ${followUpClosure}`}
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
