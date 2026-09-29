"use client";

import { useId, useState } from "react";
import { Trash } from "@phosphor-icons/react";
import { AGENTIC_DELETE_ALL_CONFIRMATION } from "@/lib/constants/agentic-profile";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { Button } from "@/shadcn-components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shadcn-components/dialog";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { ListBox, ListBoxHeader } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgenticDangerZoneProps = {
  onDeleteAll: () => void;
};

type DeleteAllDialogProps = {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Typing the word, not only clicking, because nothing here can be undone and
// transcripts older than 30 days are gone from the candidate's machine too.
function DeleteAllDialog({
  isOpen,
  onCancel,
  onConfirm,
}: DeleteAllDialogProps) {
  const inputId = useId();
  const [typed, setTyped] = useState("");
  const isConfirmed = typed.trim() === AGENTIC_DELETE_ALL_CONFIRMATION;

  function handleOpenChange(open: boolean) {
    if (open) return;
    setTyped("");
    onCancel();
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete all captured data?</DialogTitle>
          <DialogDescription>
            Every project, session and stored transcript is deleted, and every
            connected machine is disconnected. This cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor={inputId} className="font-normal">
            Type{" "}
            <span className="font-mono font-semibold">
              {AGENTIC_DELETE_ALL_CONFIRMATION}
            </span>{" "}
            to confirm
          </Label>
          <Input
            id={inputId}
            value={typed}
            autoComplete="off"
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="cursor-pointer"
            onClick={() => handleOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="cursor-pointer"
            disabled={!isConfirmed}
            onClick={() => {
              setTyped("");
              onConfirm();
            }}
          >
            Delete everything
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The one control that deletes every captured byte and disconnects every machine. */
export function AgenticDangerZone({ onDeleteAll }: AgenticDangerZoneProps) {
  const [isDialogOpen, setIsDialogOpen] = useState(false);

  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title="Delete captured data"
      />
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground text-sm text-pretty">
          Delete every project, session and transcript we hold, and disconnect
          every machine.
        </p>
        <Button
          type="button"
          variant="danger"
          className="shrink-0 cursor-pointer"
          onClick={() => setIsDialogOpen(true)}
        >
          <Trash aria-hidden />
          Delete all captured data
        </Button>
      </div>
      <DeleteAllDialog
        isOpen={isDialogOpen}
        onCancel={() => setIsDialogOpen(false)}
        onConfirm={() => {
          setIsDialogOpen(false);
          onDeleteAll();
        }}
      />
    </ListBox>
  );
}
