"use client";

import { Button } from "@/shadcn-components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shadcn-components/dialog";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ConfirmActionDialogProps = {
  isOpen: boolean;
  title: string;
  description: string;
  cancelLabel: string;
  confirmLabel: string;
  busyConfirmLabel: string;
  isBusy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Closing mid-request would hide whether the action landed, so the dialog
// holds until the action returns and the caller closes it.
/** A destructive confirmation that stays open with a busy button while its action runs. */
export function ConfirmActionDialog({
  isOpen,
  title,
  description,
  cancelLabel,
  confirmLabel,
  busyConfirmLabel,
  isBusy,
  onCancel,
  onConfirm,
}: ConfirmActionDialogProps) {
  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isBusy) onCancel();
      }}
    >
      <DialogContent showCloseButton={!isBusy}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            className="cursor-pointer"
            disabled={isBusy}
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="cursor-pointer"
            disabled={isBusy}
            onClick={onConfirm}
          >
            {isBusy ? busyConfirmLabel : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
