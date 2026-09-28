"use client";

import { DotsThree, Prohibit } from "@phosphor-icons/react";
import { useState } from "react";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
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
import { GlassIconButton } from "@/shared-components/glass-icon-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentActionsMenuProps = {
  /** Cancels the assessment; the header shows it cancelled at once. */
  onCancel: () => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The dialog sits beside the menu, not inside it: the menu unmounts its items as
// it closes, which would take a nested dialog down with it.
/** The header's overflow menu; cancel freezes the candidate out of their repository, so it confirms first. */
export function AssessmentActionsMenu({ onCancel }: AssessmentActionsMenuProps) {
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);

  function handleCancel() {
    setIsConfirmOpen(false);
    onCancel();
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <GlassIconButton variant={GlassIconButtonVariant.Secondary} label="More actions">
            <DotsThree aria-hidden weight="bold" />
          </GlassIconButton>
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

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="cursor-pointer"
              onClick={() => setIsConfirmOpen(false)}
            >
              Keep it open
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="cursor-pointer"
              onClick={handleCancel}
            >
              Cancel assessment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
