"use client";

import { pluralize } from "@/lib/helpers/common/pluralize";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shadcn-components/alert-dialog";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpFinishDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Questions not yet reached, which finishing leaves unanswered. */
  unreachedCount: number;
  onConfirm: () => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The confirm before finishing, which ends the recording and closes the workspace for good. */
export function FollowUpFinishDialog({
  isOpen,
  onOpenChange,
  unreachedCount,
  onConfirm,
}: FollowUpFinishDialogProps) {
  return (
    <AlertDialog open={isOpen} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Finish your follow-up?</AlertDialogTitle>
          <AlertDialogDescription>
            {unreachedCount === 0
              ? "Your recording stops and is sent to the company. This workspace closes and can't be reopened."
              : `You haven't reached ${pluralize(unreachedCount, "question")} yet, and ${unreachedCount === 1 ? "it stays" : "they stay"} unanswered. Your recording stops and this workspace closes for good.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="cursor-pointer">
            Keep working
          </AlertDialogCancel>
          <AlertDialogAction className="cursor-pointer" onClick={onConfirm}>
            Finish
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
