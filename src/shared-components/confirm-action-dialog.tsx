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

// Optimistic callers close it on confirm and pass isBusy false; only an action
// that can't be optimistic (leaving, which navigates) holds it open while busy.
/** A destructive confirmation, optionally held open with a busy button while its action runs. */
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
