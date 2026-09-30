"use client";

import { useState } from "react";
import { Plus } from "@phosphor-icons/react";
import { AgenticConnectFlow } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-connect-flow";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shadcn-components/dialog";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgenticConnectDialogProps = {
  /** Identifies the set of active machines; a change means one just connected. */
  activeDevicesKey: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Open only for the set of machines it was opened over, so the refresh that
// brings a newly connected machine in also closes the dialog.
/** The header's Connect machine button and the consent-and-command dialog it opens. */
export function AgenticConnectDialog({
  activeDevicesKey,
}: AgenticConnectDialogProps) {
  const [openedForKey, setOpenedForKey] = useState<string | null>(null);

  return (
    <Dialog
      open={openedForKey === activeDevicesKey}
      onOpenChange={(open) => setOpenedForKey(open ? activeDevicesKey : null)}
    >
      <DialogTrigger asChild>
        <PrimaryCtaButton type="button" className="cursor-pointer">
          <Plus aria-hidden />
          Connect machine
        </PrimaryCtaButton>
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Connect a machine</DialogTitle>
          <DialogDescription>
            Run one command where you use Claude Code. Nothing is shared with
            anyone else.
          </DialogDescription>
        </DialogHeader>
        <AgenticConnectFlow />
      </DialogContent>
    </Dialog>
  );
}
